"ui";

/**
 * ============================================================================
 * 抖音福袋助手 · DeepSeek v1-all（模式 A / B / C 全模式）
 * ============================================================================
 *
 * 与 v1-C 的关系：内核（福袋识别 / 奖品判定 / 报名校验 / 锁房开奖）完全同一份代码，
 * 只多出「怎么去某个直播间」的两种导航方式，所以两个文件可以随时切换着跑，
 * 配置和统计共用同一个存储（dsfudai_v1），不会因为换文件而清零。
 *
 *   模式C（sequential）：关注流里顺序上下滑，一间一间看（最稳，推荐）
 *   模式B（fixed）     ：只在下面勾选的指定直播间之间切换（走直播列表 / 直播内滑动）
 *   模式A（dynamic）   ：从直播列表自动搜寻 N 个直播间，非目标房记入免进名单
 *
 * 三种模式共用同一套流程：
 *   1. 从「关注 - 正在直播」列表进入第 1 个直播间；
 *   2. 在 1~6 个直播间里顺序上下滑，每个房间：
 *        - 读左上角福袋胶囊，记录开奖时间；
 *        - 只在「同一福袋」第一次见到时开一次弹窗，判断奖品是不是鱼竿；
 *   3. 空档期（最近的目标还早）回去重扫「未知」房间（新进房要 12 秒才显示福袋）；
 *   4. 最近目标的剩余时间进入 40~55 秒窗口 → 滑回去 → 点开福袋 → 点底部「一键发表评论」；
 *   5. 报名后锁死当前房间直到开奖（最多 75 秒），开奖结果弹窗自动关闭；
 *   6. 中奖只截图 + 震动 + 记日志，关掉弹窗继续巡查（24 小时内你自己去抖音领奖）；
 *   7. 开奖后原地强刷一次，最多等 15 秒看新福袋，有就记账立刻走，没有就标记「未知」稍后重扫。
 *
 * 关键设计（相对旧版修复）：
 *   - 报名成功与否必须「回读校验」，绝不再点完就 +1；
 *   - 弹窗倒计时取「锚点值」（后开奖那一行），绝不被弹幕/活动倒计时覆盖；
 *   - 左上角券图标不点：文字含「券/红包/优惠」直接跳过，误点也会记住位置并关掉；
 *   - 一次漏检不清状态，必须连续确认才判定「无福袋」；
 *   - 所有截屏帧复用并回收，长时间跑不涨内存；
 *   - 中奖弹窗绝不点「立即领取」（避免跳出直播间），只关窗。
 *
 * 使用：先手动打开抖音（停在任意页面即可）→ 点「保存并启动」。
 * ============================================================================
 */

// ==================== 0. 存储与可调参数 ====================

let storage = storages.create("dsfudai_v1");

// -------- 模式B：指定直播间默认名单 --------
const DEFAULT_FIXED_ROOMS = [
    { enabled: true, name: "汉鼎官方旗舰店", matchKey: "汉鼎*官方*" },
    { enabled: true, name: "汉鼎户外旗舰店", matchKey: "汉鼎*户外*" },
    { enabled: true, name: "领路人官方旗舰店", matchKey: "领路*" },
    { enabled: false, name: "沃鼎官方旗舰店", matchKey: "沃鼎*官方*" },
    { enabled: false, name: "富源百川官方旗舰店", matchKey: "富源*百川*" },
    { enabled: false, name: "美人鱼官方旗舰店", matchKey: "美人鱼*官方*" }
];

// 只写「官方/户外」这种通用词时自动补品牌前缀，避免所有店都匹配上
function sanitizeMatchKey(roomName, rawKey) {
    let nameStr = String(roomName || "").trim();
    let keyStr = String(rawKey || "").trim();
    if (!keyStr) return nameStr.slice(0, 2) + "*";
    let generic = keyStr.replace(/\*/g, "").trim();
    if (generic === "官方" || generic === "户外" || generic === "旗舰" || generic === "旗舰店" || generic === "专卖店") {
        let p = nameStr.slice(0, 2);
        if (p && keyStr.indexOf(p) === -1) return p + "*" + generic + "*";
    }
    return keyStr;
}

function getFixedRoomCfg(idx) {
    let saved = storage.get("fixed_room_" + idx, null);
    if (!saved) return DEFAULT_FIXED_ROOMS[idx];
    saved.matchKey = sanitizeMatchKey(saved.name, saved.matchKey);
    return saved;
}

// 屏幕比例常量：只针对本机校准，换机只需改这里
const C = {
    // 左上角「福袋 + 券」区域
    iconY1: 0.100,          // 图标区上边界
    iconY2: 0.198,          // 图标区下边界
    pillY: 0.138,           // 倒计时胶囊窄带上边界
    pillH: 0.044,           // 胶囊窄带高度
    scanXMax: 0.740,        // 1~4 号位最右边界（券展开后福袋会被推到更右边）
    slotA_L: 0.010, slotA_W: 0.270,   // 槽块A：覆盖 1、2 号位
    slotB_L: 0.240, slotB_W: 0.260,   // 槽块B：覆盖 3 号位
    slotC_L: 0.460, slotC_W: 0.280,   // 槽块C：覆盖被券推到右边的福袋
    iconOffsetY: 0.012,     // 从倒计时文字往上这么多，就是福袋肚子

    // 店名标题
    titleL: 0.130, titleT: 0.036, titleW: 0.340, titleH: 0.036,

    // 半屏福袋弹窗
    popupTop: 0.440,
    popupH: 0.540,
    joinBtnY: 0.905,        // 底部粉红大按钮中心（几何兜底用）

    // 直播列表页
    listTop: 0.110,
    listH: 0.865,
    listCardTop: 0.160,
    listCardBottom: 0.960,
    closeBtnX: 0.943, closeBtnY: 0.067,
    enterRootX: 0.250, enterRootY: 0.320,

    // 滑动
    swipeTop: 0.780,
    swipeBottom: 0.215,
    swipeMidX: 0.500,
    swipeJitterX: 0.030,

    // 结果弹窗检测带
    resultTop: 0.180, resultH: 0.640
};

const DEF_WHITE = "钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿";
const DEF_BLACK = "竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩";

// ==================== 1. UI 配置界面 ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音福袋助手 · DeepSeek v1-all（A/B/C）" textSize="19sp" textColor="#1A1A1A" textStyle="bold" marginBottom="2"/>
            <text text="顺序巡查 1~6 个直播间 → 记录福袋时间与奖品 → 开奖前 40~55 秒回去报名 → 锁房等开奖" textSize="10.5sp" textColor="#666666" marginBottom="8"/>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、巡查模式（三选一）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="modeGroup" orientation="vertical">
                        <radio id="modeC" text="模式C：关注流顺序上下滑（最稳，推荐）" checked="{{storage.get('patrolMode','sequential') === 'sequential'}}" textSize="12sp"/>
                        <radio id="modeB" text="模式B：只在下面勾选的指定直播间之间切换" checked="{{storage.get('patrolMode','sequential') === 'fixed'}}" textSize="12sp"/>
                        <radio id="modeA" text="模式A：从直播列表自动搜寻 N 个直播间" checked="{{storage.get('patrolMode','sequential') === 'dynamic'}}" textSize="12sp"/>
                    </radiogroup>
                    <horizontal gravity="center_vertical" marginTop="3">
                        <text text="模式A 搜集" textSize="12sp" w="78dp"/>
                        <input id="dynamicMaxN" inputType="number" text="{{storage.get('dynamicMaxN','6')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="个 | 非目标房免进" textSize="12sp"/>
                        <input id="badPrizeSkipMin" inputType="number" text="{{storage.get('badPrizeSkipMin','20')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="分钟" textSize="12sp"/>
                    </horizontal>
                    <text text="【模式B/A】切换直播间方式：" textSize="11sp" textColor="#0055AA" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="horizontal">
                        <radio id="methodList" text="从直播列表进(准)" checked="{{storage.get('switchMethod','list') === 'list'}}" textSize="12sp"/>
                        <radio id="methodSwipe" text="直播内滑动找(快)" checked="{{storage.get('switchMethod','list') === 'swipe'}}" textSize="12sp"/>
                    </radiogroup>
                    <horizontal gravity="center_vertical">
                        <text text="单次最多滑动" textSize="12sp" w="95dp"/>
                        <input id="maxSwipeCount" inputType="number" text="{{storage.get('maxSwipeCount','8')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="个房间" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、模式B 指定名单（匹配词用 * 分段，如 汉鼎*官方*）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="启用" w="38dp" textSize="11sp" textColor="#666666"/>
                        <text text="直播间名称" w="0dp" layout_weight="1.15" textSize="11sp" textColor="#666666"/>
                        <text text="画面匹配词" w="0dp" layout_weight="1" textSize="11sp" textColor="#666666"/>
                        <button id="restoreDefaultRoomsBtn" text="默认" style="Widget.AppCompat.Button.Borderless" w="52dp" h="30dp" textSize="10sp"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk0" checked="{{getFixedRoomCfg(0).enabled}}" w="38dp"/>
                        <input id="name0" text="{{getFixedRoomCfg(0).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key0" text="{{getFixedRoomCfg(0).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk1" checked="{{getFixedRoomCfg(1).enabled}}" w="38dp"/>
                        <input id="name1" text="{{getFixedRoomCfg(1).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key1" text="{{getFixedRoomCfg(1).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk2" checked="{{getFixedRoomCfg(2).enabled}}" w="38dp"/>
                        <input id="name2" text="{{getFixedRoomCfg(2).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key2" text="{{getFixedRoomCfg(2).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk3" checked="{{getFixedRoomCfg(3).enabled}}" w="38dp"/>
                        <input id="name3" text="{{getFixedRoomCfg(3).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key3" text="{{getFixedRoomCfg(3).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk4" checked="{{getFixedRoomCfg(4).enabled}}" w="38dp"/>
                        <input id="name4" text="{{getFixedRoomCfg(4).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key4" text="{{getFixedRoomCfg(4).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk5" checked="{{getFixedRoomCfg(5).enabled}}" w="38dp"/>
                        <input id="name5" text="{{getFixedRoomCfg(5).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key5" text="{{getFixedRoomCfg(5).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、巡查与时间参数" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal gravity="center_vertical">
                        <text text="巡查房间数" textSize="12sp" w="95dp"/>
                        <input id="patrolMaxN" inputType="number" text="{{storage.get('patrolMaxN','6')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="个 (1~6)" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec','12')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (等不到记为“未知”，稍后重扫)" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="报名窗口" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec','40')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="~" textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec','55')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒内点评论（压哨）" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="开奖后等新袋" textSize="12sp" w="95dp"/>
                        <input id="newBagWaitSec" inputType="number" text="{{storage.get('newBagWaitSec','15')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (先强刷一次再等)" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="无福袋超时" textSize="12sp" w="95dp"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin','20')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="分钟自动停止" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <Switch id="rescanToggle" text="空档期回去重扫“未知/没有福袋”的房间" checked="{{storage.get('rescanUnknown', true)}}" textSize="12sp" marginTop="3"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="四、奖品过滤（只认鱼竿）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="onlyTargetToggle" text="开启奖品过滤（非鱼竿不报名）" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp" marginBottom="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="必含词" textSize="12sp" w="62dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords','钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除词" textSize="12sp" w="62dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords','竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <Switch id="unknownAsTargetToggle" text="读不出奖品（纯图片/识别空）时按“目标”处理" checked="{{storage.get('unknownAsTarget', true)}}" textSize="12sp"/>
                    <Switch id="weakRodToggle" text="只出现单个“竿”字也算目标（会更宽）" checked="{{storage.get('weakRodAsTarget', true)}}" textSize="12sp"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="五、粉丝团与互动" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="fanClubGroup" orientation="vertical">
                        <radio id="fcOff" text="遇到需要粉丝团的福袋：跳过（不花钱，推荐）" checked="{{storage.get('fanClubMode','off') === 'off'}}" textSize="12sp"/>
                        <radio id="fcAuto" text="遇到需要粉丝团的福袋：自动加入（会消耗 1 抖币！）" checked="{{storage.get('fanClubMode','off') === 'auto'}}" textSize="12sp"/>
                    </radiogroup>
                    <Switch id="randomLikeToggle" text="等待时偶尔拟人连点点赞（弹窗打开/开奖前5秒不点）" checked="{{storage.get('randomLike', true)}}" textSize="12sp" marginTop="2"/>
                    <Switch id="autoHomeToggle" text="超时无目标时退回桌面" checked="{{storage.get('autoHome', false)}}" textSize="12sp"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="六、数据看板" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <text id="statText" text="累计参与：0 次 | 累计中奖：0 次" textSize="13sp" textColor="#0066CC"/>
                    <text id="logText" text="最近：等待启动..." textSize="10.5sp" textColor="#555555" marginTop="3"/>
                    <horizontal marginTop="3">
                        <button id="resetStatBtn" text="清零统计" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                        <button id="openLogBtn" text="查看日志文件" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                    </horizontal>
                </vertical>
            </card>

            <horizontal marginTop="6">
                <button id="startBtn" text="保存并启动" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
                <button id="stopBtn" text="停止运行" w="105dp" h="46dp" textSize="14sp" marginLeft="8"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局状态 ====================

let workThread = null;
let floatWindow = null;
let isPaused = false;
let isRunning = false;

let W = 0;
let H = 0;

let rooms = [];        // 房间记录（按店名去重）
let order = [];        // 关注流里的物理顺序（店名）
let curPos = -1;       // 当前所在物理位置
let curName = "";      // 当前识别到的店名
let dir = 1;           // 巡查方向 1=下滑

let lastFoundBagGlobalAt = 0;
let lastLikeAt = 0;
let logPath = "";

// ==================== 3. 日志与统计 ====================

function pad2(n) { return (n < 10 ? "0" : "") + n; }

function todayStr() {
    let d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
}

function initLogFile() {
    try {
        files.ensureDir("/sdcard/DeepSeekFudai/");
        logPath = "/sdcard/DeepSeekFudai/log_" + todayStr() + ".log";
        files.append(logPath, "\n===== " + new Date().toTimeString().slice(0, 8) + " 启动 v1-all =====\n");
    } catch (e) {
        logPath = "";
    }
}

function log(msg) {
    let d = new Date();
    let line = "[" + pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()) + "] " + msg;
    try { console.log(line); } catch (e) { }
    if (logPath) { try { files.append(logPath, line + "\n"); } catch (e) { } }
    try {
        ui.run(function () {
            try { if (ui.logText) ui.logText.setText("最近：" + line); } catch (e) { }
        });
    } catch (e) { }
}

function refreshStatUI() {
    let j = parseInt(storage.get("joinCount", 0), 10) || 0;
    let w = parseInt(storage.get("winCount", 0), 10) || 0;
    try {
        ui.run(function () {
            try { if (ui.statText) ui.statText.setText("累计参与：" + j + " 次 | 累计中奖：" + w + " 次"); } catch (e) { }
        });
    } catch (e) { }
}

function countJoinOnce(room, why) {
    if (!room.bagKey) {
        room.bagKey = room.key + "#" + Math.round((room.endAt || Date.now()) / 1000);
    }
    let k = room.bagKey;
    if (room.countedBagKey === k) return false;
    room.countedBagKey = k;
    let n = (parseInt(storage.get("joinCount", 0), 10) || 0) + 1;
    storage.put("joinCount", n);
    refreshStatUI();
    log("✅ 记一次参与 [" + room.name + "] " + why + "（累计 " + n + "）");
    return true;
}

// ==================== 4. 暂停、点击、滑动 ====================

function waitIfPaused() {
    while (isPaused) sleep(250);
}

function pauseSleep(ms) {
    let left = Math.floor(ms);
    while (left > 0) {
        waitIfPaused();
        let s = Math.min(200, left);
        sleep(s);
        left -= s;
    }
}

function safeClick(x, y, off, fast) {
    waitIfPaused();
    let o = off || 8;
    let mo = Math.min(4, o);
    let dx = (random(0, 1) === 0 ? 1 : -1) * random(mo, o);
    let dy = (random(0, 1) === 0 ? 1 : -1) * random(mo, o);
    let tx = Math.max(8, Math.min(W - 8, Math.floor(x + dx)));
    let ty = Math.max(8, Math.min(H - 8, Math.floor(y + dy)));

    let nearFw = !!floatWindow && (tx > W * 0.55 && ty > H * 0.14 && ty < H * 0.62);
    if (nearFw) { try { floatWindow.setTouchable(false); } catch (e) { } sleep(45); }

    try { press(tx, ty, random(40, 80)); } catch (e) { }
    dropFrame();

    if (nearFw) { sleep(45); try { floatWindow.setTouchable(true); } catch (e) { } }

    pauseSleep(fast ? random(480, 760) : random(900, 1400));
}

function swipeOne(dirn) {
    let sx = Math.floor(W * C.swipeMidX) + random(-Math.floor(W * C.swipeJitterX), Math.floor(W * C.swipeJitterX));
    let ex = sx + random(-18, 18);
    let y1, y2;
    if (dirn > 0) { y1 = Math.floor(H * C.swipeTop); y2 = Math.floor(H * C.swipeBottom); }
    else { y1 = Math.floor(H * C.swipeBottom); y2 = Math.floor(H * C.swipeTop); }
    try { swipe(sx, y1, ex, y2, random(320, 430)); } catch (e) { }
}

// ==================== 5. 取帧与 OCR（帧复用 + 回收） ====================

let _frame = null;
let _frameAt = 0;

function getFrame(maxAge) {
    let age = maxAge || 800;
    let t = Date.now();
    if (_frame && (t - _frameAt) <= age) return _frame;
    if (_frame) { try { _frame.recycle(); } catch (e) { } _frame = null; }
    try { _frame = captureScreen(); } catch (e) { _frame = null; }
    _frameAt = Date.now();
    return _frame;
}

function dropFrame() {
    if (_frame) { try { _frame.recycle(); } catch (e) { } _frame = null; }
    _frameAt = 0;
}

let ocrEngine = null;
let ocrName = "";

function initOcr() {
    try {
        if (typeof $ocr !== "undefined" && typeof $ocr.create === "function") {
            try {
                ocrEngine = $ocr.create({ models: "default" });
                ocrName = "$ocr";
                log("OCR 引擎: $ocr.create");
                return true;
            } catch (e) { }
        }
        if (typeof ocr !== "undefined") {
            try { ocr.mode = "mlkit"; } catch (e) { }
            if (ocr.mlkit && typeof ocr.mlkit.detect === "function") {
                ocrEngine = ocr.mlkit; ocrName = "mlkit";
                log("OCR 引擎: ML Kit");
                return true;
            }
            if (typeof ocr.detect === "function") {
                ocrEngine = ocr; ocrName = "ocr";
                log("OCR 引擎: 全局 ocr");
                return true;
            }
        }
    } catch (e) {
        log("OCR 初始化异常: " + e);
    }
    log("⚠ 未找到可用的 OCR 引擎");
    return false;
}

function detectRaw(img) {
    try {
        if (ocrEngine && typeof ocrEngine.detect === "function") return ocrEngine.detect(img);
        if (typeof ocr !== "undefined" && typeof ocr.detect === "function") return ocr.detect(img);
    } catch (e) { }
    return null;
}

function ocrRegion(l, t, w, h, scale) {
    let out = [];
    let frame = getFrame();
    if (!frame) return out;
    let fw, fh;
    try { fw = frame.getWidth(); fh = frame.getHeight(); } catch (e) { return out; }
    let L = Math.max(0, Math.floor(l));
    let T = Math.max(0, Math.floor(t));
    let Wd = Math.floor(Math.min(w, fw - L));
    let Hd = Math.floor(Math.min(h, fh - T));
    if (Wd < 8 || Hd < 6) return out;

    let clip = null, scaled = null;
    try {
        clip = images.clip(frame, L, T, Wd, Hd);
        if (!clip) return out;
        let img = clip;
        let sc = 1.0;
        if (scale && scale > 1.05 && typeof images.scale === "function") {
            scaled = images.scale(clip, scale, scale);
            if (scaled) { img = scaled; sc = scale; }
        }
        let raw = detectRaw(img);
        if (!raw || !raw.length) return out;
        for (let i = 0; i < raw.length; i++) {
            let it = raw[i];
            if (!it) continue;
            let txt = "";
            if (typeof it === "string") txt = it;
            else txt = it.text || it.label || "";
            if (!txt) continue;
            let cx = Math.floor(Wd / 2), cy = Math.floor(Hd / 2);
            let b = it.bounds || it.rect || null;
            if (b) {
                try {
                    if (typeof b.centerX === "function") { cx = Math.floor(b.centerX() / sc); cy = Math.floor(b.centerY() / sc); }
                    else if (typeof b.left === "number") { cx = Math.floor(((b.left + b.right) / 2) / sc); cy = Math.floor(((b.top + b.bottom) / 2) / sc); }
                } catch (e) { }
            }
            out.push({
                raw: String(txt),
                text: String(txt).replace(/\s+/g, ""),
                x: L + cx,
                y: T + cy
            });
        }
    } catch (e) {
    } finally {
        if (scaled) { try { scaled.recycle(); } catch (e) { } }
        if (clip) { try { clip.recycle(); } catch (e) { } }
    }
    return out;
}

// ==================== 6. 文本工具 ====================

function fmtSec(sec) {
    let s = Math.max(0, Math.round(sec));
    let m = Math.floor(s / 60);
    let r = s % 60;
    return pad2(m) + ":" + pad2(r);
}

function parseSec(txt) {
    if (!txt) return 0;
    let s = String(txt)
        .replace(/[Oo〇○]/g, "0")
        .replace(/[lI|!]/g, "1")
        .replace(/：/g, ":")
        .replace(/\s+/g, "");
    // 只认冒号，避免把「11.11」「299.00」当成倒计时
    let m = s.match(/(\d{1,2}):(\d{2})/);
    if (m) {
        let mm = parseInt(m[1], 10), ss = parseInt(m[2], 10);
        if (mm <= 20 && ss < 60 && (mm * 60 + ss) >= 1) return mm * 60 + ss;
    }
    let m2 = s.match(/(\d{1,2})分(?:(\d{1,2})秒?)?/);
    if (m2) {
        let mm = parseInt(m2[1], 10);
        let ss = m2[2] ? parseInt(m2[2], 10) : 0;
        let v = mm * 60 + ss;
        if (mm <= 20 && ss < 60 && v >= 1) return v;
    }
    return 0;
}

function tagStateOf(txt) {
    let t = String(txt || "");
    if (t.indexOf("已参") !== -1 || t.indexOf("已领") !== -1 || t.indexOf("成功") !== -1) return "joined";
    if (t.indexOf("待参") !== -1 || t.indexOf("去参与") !== -1 || t.indexOf("立即参与") !== -1) return "pending";
    return "";
}

function isCouponTag(txt) {
    let t = String(txt || "");
    if (t.indexOf("福袋") !== -1) return false;
    return t.indexOf("券") !== -1 || t.indexOf("红包") !== -1 || t.indexOf("优惠") !== -1 ||
        t.indexOf("满减") !== -1 || t.indexOf("折扣") !== -1 || t.indexOf("补贴") !== -1 ||
        t.indexOf("领") !== -1 || t.indexOf("购物金") !== -1;
}

function isNoiseTitle(t) {
    let s = String(t || "");
    let kws = ["抖音商城", "关注的店", "互关", "已关注", "正在直", "直播中", "销量", "搜过",
        "口碑", "涨粉", "好评", "服务", "回购", "同城", "推荐", "关注", "精选", "商城"];
    for (let i = 0; i < kws.length; i++) if (s.indexOf(kws[i]) !== -1) return true;
    return false;
}

function cleanName(raw) {
    let t = String(raw || "").replace(/\s+/g, "");
    t = t.replace(/抖音商城双11|抖音商城|抖音旗舰|关注的店|互关|已关注|加关注|正在直播|正在直|直播中|口碑分|月涨粉|万人搜过|店铺回购|好评率|好评/g, "");
    t = t.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "");
    let m = t.match(/^(.*?(?:旗舰店|专卖店|专营店|官方店|渔具店|钓具店|户外店|小店))/);
    if (m && m[1].length >= 3) return m[1];
    let m2 = t.match(/^(.*?(?:旗舰|专卖|专营))/);
    if (m2 && m2[1].length >= 2) return m2[1] + "店";
    return t.slice(0, 10);
}

function coreKey(s) {
    let t = String(s || "").replace(/(旗舰店|专卖店|专营店|官方店|渔具店|钓具店|户外店|直播间)/g, "");
    t = t.replace(/\s+/g, "");
    return t.slice(0, 4);
}

function sameShop(a, b) {
    let ca = cleanName(a), cb = cleanName(b);
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    let outA = ca.indexOf("户外") !== -1;
    let outB = cb.indexOf("户外") !== -1;
    if (outA !== outB) return false;
    let ka = coreKey(ca), kb = coreKey(cb);
    if (ka.length >= 2 && kb.length >= 2) {
        if (ka === kb) return true;
        if (ca.indexOf(kb) !== -1) return true;
        if (cb.indexOf(ka) !== -1) return true;
    }
    return false;
}

function roomKey(name) { return coreKey(cleanName(name)) + (cleanName(name).indexOf("户外") !== -1 ? "@out" : ""); }

// ---------- 标题合法性 / 前台 App 判断（防止把 AutoJs 或别的 App 的文字当成房间） ----------

const UI_NOISE = ["巡查", "参数", "模式", "指定", "名单", "奖品", "过滤", "粉丝团", "看板",
    "设置", "启动", "停止", "保存", "统计", "清零", "窗口", "悬浮", "标签", "按钮", "输入", "日志",
    "直播", "商品", "信息", "评论", "礼物", "点赞", "分享", "关注",
    "好评", "销量", "口碑", "人气", "保障", "退货", "物流", "评分", "榜单", "总榜",
    "底价", "补贴", "领取", "优惠", "包邮", "运费险", "无理由"];

function isPlausibleTitle(nm) {
    if (!nm) return false;
    if (nm.length < 2 || nm.length > 14) return false;
    for (let i = 0; i < UI_NOISE.length; i++) {
        if (nm.indexOf(UI_NOISE[i]) !== -1) return false;
    }
    let kws = ["店", "旗舰", "官方", "户外", "专卖", "专营", "渔具", "钓具", "品牌", "专柜", "商城"];
    for (let i = 0; i < kws.length; i++) {
        if (nm.indexOf(kws[i]) !== -1) return true;
    }
    // 纯品牌名（如“化氏”“天元”）一般 2~4 个字，放行
    if (/^[\u4e00-\u9fa5]{2,4}$/.test(nm)) return true;
    return false;
}

function isDouyinForeground() {
    let p = "";
    try { p = currentPackage(); } catch (e) { return true; }
    if (!p) return true;
    if (p.indexOf("aweme") !== -1 || p.indexOf("douyin") !== -1) return true;
    return false;
}

function shortName(n) {
    let c = cleanName(n);
    if (c.length > 5) c = c.slice(0, 5);
    return c;
}

// 悬浮窗用：显示房间全名（10 字以内），避免只看到半个名字认错房
function dispName(n) {
    let c = cleanName(n);
    if (c.length > 10) c = c.slice(0, 10);
    return c;
}

// ==================== 7. 左上角福袋识别（含券排除） ====================

const STRUCT_KWS = ["一键发表评论", "后开奖", "立即参与", "去完成", "任务已完成",
    "请勿离开直播间", "福袋奖品", "超级福袋"];

// 把“倒计时/待参与”文字的 Y 换成福袋肚子中心的 Y（并限制在图标区域 10%~17% 内，
// 避免点到上面那行“服务保障/户外装备推荐榜”）
function iconY(textY) {
    let y = Math.floor(textY - H * C.iconOffsetY);
    let lo = Math.floor(H * 0.100);
    let hi = Math.floor(H * 0.170);
    return Math.max(lo, Math.min(hi, y));
}

function findFudai(light, minX) {
    let lo = minX || 0;
    let y1 = Math.floor(H * C.iconY1);
    let y2 = Math.floor(H * C.iconY2);
    let xMax = Math.floor(W * C.scanXMax);

    // 1) 无障碍节点（最快）
    // 注意：descMatches/textMatches 是「整串匹配」，必须用 .* 包住，否则像「福袋 00:11 后开奖」这种描述永远匹配不上
    let re = /.*(\d{1,2})\s*[:：]\s*(\d{2}).*/;
    let node = null;
    try {
        node = descMatches(re).boundsInside(lo, y1, xMax, y2).findOne(50);
        if (!node) node = textMatches(re).boundsInside(lo, y1, xMax, y2).findOne(50);
    } catch (e) { }
    if (node) {
        let txt = "";
        try { txt = (node.desc() || "") + (node.text() || ""); } catch (e) { }
        if (txt && !isCouponTag(txt)) {
            let sec = parseSec(txt);
            if (sec >= 1) {
                let b = node.bounds();
                return {
                    x: b.centerX(),
                    y: iconY(b.centerY()),
                    remainSec: sec, tag: txt, state: tagStateOf(txt), src: "node"
                };
            }
        }
    }

    // 2) 胶囊窄带 2.4 倍微距 OCR
    // 收集候选再按优先级选：有粉紫福袋图标的倒计时 > 已参与/待参与 > 其它倒计时
    // （直播画面里“会员 14:54”“双11倒计时”也是 MM:SS，不能当成福袋）
    let bandT = Math.floor(H * C.pillY);
    let bandH = Math.floor(H * C.pillH);
    let slots = [
        [Math.max(lo, Math.floor(W * C.slotA_L)), Math.floor(W * C.slotA_W)],
        [Math.max(lo, Math.floor(W * C.slotB_L)), Math.floor(W * C.slotB_W)],
        [Math.max(lo, Math.floor(W * C.slotC_L)), Math.floor(W * C.slotC_W)]
    ];
    let pinkCount = [];
    let tagCand = [];
    let otherCount = [];
    for (let si = 0; si < slots.length; si++) {
        let L0 = slots[si][0];
        let W0 = Math.min(slots[si][1], xMax - L0);
        if (W0 < 24) continue;
        let items = ocrRegion(L0, bandT, W0, bandH, 2.4);
        for (let i = 0; i < items.length; i++) {
            let it = items[i];
            if (it.x < lo) continue;
            if (isCouponTag(it.text)) continue;
            let sec = parseSec(it.raw || it.text);
            if (sec >= 1 && sec <= 1800) {
                let c = {
                    x: it.x, y: iconY(it.y),
                    remainSec: sec, tag: it.text, state: tagStateOf(it.text), src: "pill"
                };
                if (hasPinkIcon(it.x)) pinkCount.push(c); else otherCount.push(c);
                continue;
            }
            let st = tagStateOf(it.text);
            if (st) {
                tagCand.push({ x: it.x, y: iconY(it.y), remainSec: 0, tag: it.text, state: st, src: "pillTag" });
            } else if (it.text.indexOf("福袋") !== -1) {
                tagCand.push({ x: it.x, y: iconY(it.y), remainSec: 0, tag: it.text, state: "", src: "pillWord" });
            }
        }
    }
    if (pinkCount.length > 0) return pinkCount[0];
    if (tagCand.length > 0) return tagCand[0];
    if (otherCount.length > 0) return otherCount[0];
    if (light) return null;

    // 3) 常规高度带兜底
    let items3 = ocrRegion(Math.max(0, lo), y1, Math.min(W, xMax - lo), y2 - y1, 1.0);
    for (let i = 0; i < items3.length; i++) {
        let it = items3[i];
        if (it.x < lo) continue;
        if (isCouponTag(it.text)) continue;
        let sec = parseSec(it.raw || it.text);
        if (sec >= 1 && sec <= 1800) {
            return { x: it.x, y: iconY(it.y), remainSec: sec, tag: it.text, state: tagStateOf(it.text), src: "band" };
        }
        let st = tagStateOf(it.text);
        if (st) return { x: it.x, y: iconY(it.y), remainSec: 0, tag: it.text, state: st, src: "bandTag" };
    }

    // 4) 粉紫色图标找色兜底
    return findFudaiByColor(lo);
}

// 用“粉紫福袋图标”的精确色卡在候选 x 附近确认一下，用来区分“会员/活动倒计时”
function hasPinkIcon(x) {
    try {
        let f = getFrame(400);
        if (!f) return false;
        let cx = Math.floor(x);
        let rx = Math.max(0, cx - Math.floor(W * 0.045));
        let ry = Math.floor(H * (C.iconY1 - 0.005));
        let rw = Math.min(W - rx, Math.floor(W * 0.09));
        let rh = Math.floor(H * 0.055);
        if (rw < 10 || rh < 10) return false;
        let tpls = [
            { first: "#F264C3", offsets: [[6, 4, "#EB58B8"], [-5, 6, "#F778CE"], [0, -6, "#FF9CE0"]], th: 40 },
            { first: "#F788D8", offsets: [[5, 4, "#EE6AC8"], [-4, 5, "#FCA2E4"], [0, -5, "#FFB8EC"]], th: 40 }
        ];
        for (let i = 0; i < tpls.length; i++) {
            if (images.findMultiColors(f, tpls[i].first, tpls[i].offsets, {
                region: [rx, ry, rw, rh], threshold: tpls[i].th
            })) return true;
        }
    } catch (e) { }
    return false;
}

function findFudaiByColor(minX) {
    if (!storage.get("colorIconDetect", true)) return null;
    try {
        let frame = getFrame();
        if (!frame) return null;
        let startX = Math.max(Math.floor(W * 0.02), minX || 0);
        let regY = Math.floor(H * 0.115);
        let regW = Math.floor(W * C.scanXMax) - startX;
        let regH = Math.floor(H * 0.058);
        if (regW <= 20) return null;
        let tpls = [
            { first: "#F264C3", offsets: [[6, 4, "#EB58B8"], [-5, 6, "#F778CE"], [0, -6, "#FF9CE0"]], th: 38 },
            { first: "#F788D8", offsets: [[5, 4, "#EE6AC8"], [-4, 5, "#FCA2E4"], [0, -5, "#FFB8EC"]], th: 38 }
        ];
        for (let i = 0; i < tpls.length; i++) {
            let pt = images.findMultiColors(frame, tpls[i].first, tpls[i].offsets, {
                region: [startX, regY, regW, regH], threshold: tpls[i].th
            });
            if (pt) return { x: pt.x, y: pt.y + 6, remainSec: 0, tag: "粉紫图标", state: "", src: "color" };
        }
    } catch (e) { }
    return null;
}

function isLoadingScreen() {
    let f = getFrame(400);
    if (!f) return true;
    let pts = [[0.2, 0.2], [0.5, 0.2], [0.8, 0.2], [0.2, 0.5], [0.5, 0.5], [0.8, 0.5], [0.2, 0.8], [0.5, 0.8], [0.8, 0.8]];
    let dark = 0, ok = 0;
    for (let i = 0; i < pts.length; i++) {
        let c = 0;
        try { c = f.pixel(Math.floor(W * pts[i][0]), Math.floor(H * pts[i][1])); } catch (e) { continue; }
        ok++;
        if (colors.red(c) < 28 && colors.green(c) < 28 && colors.blue(c) < 28) dark++;
    }
    if (ok === 0) return false;
    return dark >= Math.floor(ok * 0.85);
}

// ==================== 8. 弹窗读取 / 开窗 / 报名 / 关窗 ====================

function isTaskLine(t) {
    let s = String(t || "");
    if (s.length < 2) return true;
    let kws = ["任务", "已完成", "参与", "评论", "关注", "点赞", "浏览", "分享", "粉丝团", "加入",
        "倒计时", "后开奖", "开奖", "抽奖", "规则", "说明", "人已", "领取", "查看", "0元",
        "免单", "仅剩", "点击", "即可", "剩余", "距结束", "立即", "去完成"];
    for (let i = 0; i < kws.length; i++) if (s.indexOf(kws[i]) !== -1) return true;
    return false;
}

function stripTitle(t) {
    let s = String(t || "");
    s = s.replace(/超级福袋/g, "").replace(/福袋奖品/g, "").replace(/福袋/g, "")
        .replace(/奖品/g, "").replace(/恭喜/g, "").replace(/获得/g, "");
    return s;
}

function pickPopupCountdown(items, pillSec) {
    let anchorY = -1;
    for (let i = 0; i < items.length; i++) {
        if (items[i].text.indexOf("后开奖") !== -1 || items[i].text.indexOf("开奖") !== -1) {
            anchorY = items[i].y; break;
        }
    }
    let anchored = [];
    let all = [];
    for (let i = 0; i < items.length; i++) {
        let sec = parseSec(items[i].raw || items[i].text);
        if (sec < 2) continue;
        all.push(sec);
        if (anchorY > 0 && Math.abs(items[i].y - anchorY) <= Math.floor(H * 0.035)) anchored.push(sec);
    }
    if (anchored.length > 0) {
        if (pillSec && pillSec > 0) {
            let best = anchored[0], bd = Math.abs(anchored[0] - pillSec);
            for (let i = 1; i < anchored.length; i++) {
                let d = Math.abs(anchored[i] - pillSec);
                if (d < bd) { bd = d; best = anchored[i]; }
            }
            return best;
        }
        let mx = anchored[0];
        for (let i = 1; i < anchored.length; i++) if (anchored[i] > mx) mx = anchored[i];
        return mx;
    }
    // 没有“后开奖”锚点：先信胶囊
    if (pillSec && pillSec > 0) return pillSec;
    // 胶囊也没时间（左上角只显示“待参与/已参与”）→ 取弹窗里所有倒计时的中位数
    if (all.length > 0) {
        all.sort(function (a, b) { return a - b; });
        return all[Math.floor(all.length / 2)];
    }
    return 0;
}

function readPopupDetail(pillSec) {
    let top = Math.floor(H * C.popupTop);
    let hh = Math.floor(H * C.popupH);
    let items = ocrRegion(0, top, W, hh, 1.0);
    let full = "";
    let prizeAll = "";
    let joinBtn = null;
    let closeBtn = null;
    let structHit = 0, kwHit = 0;
    for (let i = 0; i < items.length; i++) {
        let it = items[i];
        let t = it.text;
        full += t + " ";
        if (t.indexOf("一键发表") !== -1 || t.indexOf("发表评论") !== -1) { if (!joinBtn) joinBtn = it; }
        if (t === "X" || t === "x" || t === "×") { if (!closeBtn) closeBtn = it; }
        if (!isTaskLine(t)) {
            let s = stripTitle(t);
            if (s) prizeAll += s + " ";
        }
    }
    for (let k = 0; k < STRUCT_KWS.length; k++) {
        if (full.indexOf(STRUCT_KWS[k]) !== -1) { structHit++; kwHit++; }
    }
    // 去掉片段之间的空格再判定，否则“357人 已参与”这种被拆开的文案会漏判
    full = full.split(" ").join("");
    let isF = (structHit >= 1) && (kwHit >= 1) &&
        (full.indexOf("福袋") !== -1 || full.indexOf("后开奖") !== -1 || full.indexOf("一键发表评论") !== -1 ||
            full.indexOf("请勿离开直播间") !== -1 || full.indexOf("任务已完成") !== -1);
    // “已报名”判定：绝不能用裸的“已参与”，否则弹窗右上角“360人已参与”会误判成已报名
    let joinedFlag = (full.indexOf("任务已完成") !== -1 || full.indexOf("请勿离开直播间") !== -1 ||
        full.indexOf("参与成功") !== -1 || full.indexOf("已参与抽奖") !== -1 || full.indexOf("失去抽奖资格") !== -1);
    if (!joinedFlag && full.indexOf("已参与") !== -1) {
        // 排除「358人已参与」「已参与人数 358」这类统计文案
        let s2 = full.split("人已参与").join("").split("已参与人数").join("");
        s2 = s2.replace(/已参与\d+/g, "");
        if (s2.indexOf("已参与") !== -1) joinedFlag = true;
    }
    return {
        items: items,
        full: full,
        prizeText: prizeAll.trim(),
        minSec: pickPopupCountdown(items, pillSec),
        isFudai: isF,
        joinBtn: joinBtn,
        closeBtn: closeBtn,
        joined: joinedFlag,
        lost: (full.indexOf("失去抽奖资格") !== -1),
        fanClub: (full.indexOf("粉丝团") !== -1),
        fanClubBtn: (full.indexOf("加入粉丝团") !== -1 || full.indexOf("加入购物粉丝团") !== -1),
        hasCommentBtn: (full.indexOf("一键发表评论") !== -1 || full.indexOf("发表评论") !== -1 || joinBtn !== null)
    };
}

function isCouponPopup(s) {
    if (!s) return false;
    if (s.indexOf("福袋") !== -1 || s.indexOf("后开奖") !== -1) return false;
    let kws = ["满减", "立即使用", "开心收下", "去使用", "优惠券", "领券", "红包", "翻卡", "券后", "元券", "立减", "购物金",
        // 点了左上角“券/权益”图标后抖音自己弹的那类提示
        "权益", "非商品", "直播间内", "仅限", "不可用", "不支持", "请到直播间", "该权益"];
    for (let i = 0; i < kws.length; i++) if (s.indexOf(kws[i]) !== -1) return true;
    return false;
}

function isCouponX(room, x) {
    if (!room || !room.couponXs) return false;
    let now = Date.now();
    for (let i = 0; i < room.couponXs.length; i++) {
        let e = room.couponXs[i];
        if (!e || typeof e.x !== "number") continue;
        if (now - e.t > 10 * 60000) continue;   // 券图标可能消失，10 分钟后失效
        if (Math.abs(e.x - x) < W * 0.05) return true;
    }
    return false;
}

function memoCouponX(room, x) {
    if (!room) return;
    if (!room.couponXs) room.couponXs = [];
    room.couponXs.push({ x: x, t: Date.now() });
    if (room.couponXs.length > 6) room.couponXs.shift();
}

function closePopup() {
    safeClick(Math.floor(W * 0.5), Math.floor(H * 0.262), 10, true);
    pauseSleep(300);
    if (!popupStillOpen()) return true;
    safeClick(Math.floor(W * 0.5), Math.floor(H * 0.225), 10, true);
    pauseSleep(300);
    if (!popupStillOpen()) return true;
    // 点空白关不掉（券弹窗/结果弹窗就是这样）→ 走多点验证关闭
    return closePopupSmart(false);
}

function ensurePopupOpen(room, bag) {
    let d0 = readPopupDetail(bag ? bag.remainSec : 0);
    if (d0.isFudai) return "OK";

    let cand = (bag && bag.x > 0) ? bag : findFudai(false, 0);
    if (!cand) { log("未找到福袋图标，无法开弹窗"); return "NO_ICON"; }

    // 候选：当前位置 + 往右一个（券/权益图标通常排在福袋左边）
    let tries = [cand];
    let alt = findFudai(false, cand.x + Math.floor(W * 0.05));
    if (alt && Math.abs(alt.x - cand.x) > W * 0.02) tries.push(alt);

    let offs = [[0, 0], [0, Math.floor(H * 0.015)], [0, -Math.floor(H * 0.012)]];
    for (let ti = 0; ti < tries.length; ti++) {
        let c = tries[ti];
        if (isCouponX(room, c.x)) continue;   // 已知是券/权益的位置，别重复点
        let hitOther = false;
        for (let oi = 0; oi < offs.length; oi++) {
            waitIfPaused();
            safeClick(c.x + offs[oi][0], c.y + offs[oi][1], 5, true);
            pauseSleep(random(650, 880));
            let d = readPopupDetail(bag ? bag.remainSec : 0);
            if (d.isFudai) return "OK";
            if (isCouponPopup(d.full)) {
                log("点到券/权益弹窗（" + (d.full.trim().slice(0, 12) || "无文字") + "），关掉并记住该位置");
                memoCouponX(room, c.x);
                closePopup();
                hitOther = true;
                break;   // 换下一个候选位置，别再点同一个图标
            }
            if (isLoadingScreen()) pauseSleep(1000);
        }
        if (hitOther) continue;
    }
    return "NO_POPUP";
}

function findJoinButtonByBand() {
    let f = getFrame(300);
    if (!f) return null;
    let y1 = Math.floor(H * 0.820);
    let y2 = Math.floor(H * 0.965);
    let xs = [0.28, 0.38, 0.48, 0.58, 0.68];
    let bestY = -1, bestCnt = 0;
    let step = Math.max(3, Math.floor(H * 0.0035));
    for (let y = y1; y <= y2; y += step) {
        let cnt = 0;
        for (let i = 0; i < xs.length; i++) {
            let c = 0;
            try { c = f.pixel(Math.floor(W * xs[i]), y); } catch (e) { continue; }
            let r = colors.red(c), g = colors.green(c), b = colors.blue(c);
            if (r > 170 && g < 140 && b > 80 && b < 225) cnt++;
        }
        if (cnt > bestCnt) { bestCnt = cnt; bestY = y; }
    }
    if (bestCnt >= 3 && bestY > 0) return { x: Math.floor(W * 0.5), y: bestY };
    return null;
}

function clickJoinButton(d) {
    let node = null;
    try {
        node = textContains("一键发表评论").findOne(50) || descContains("一键发表评论").findOne(50);
        if (!node) node = textContains("一键评论").findOne(30);
    } catch (e) { }
    if (node) {
        let b = node.bounds();
        log("点击[一键发表评论]（无障碍节点）");
        safeClick(b.centerX(), b.centerY(), 5, true);
        return true;
    }
    if (d && d.joinBtn) {
        log("点击[一键发表评论]（OCR 定位）");
        safeClick(d.joinBtn.x, d.joinBtn.y, 5, true);
        return true;
    }
    let band = findJoinButtonByBand();
    if (band) {
        log("点击[一键发表评论]（底部色带定位 Y=" + band.y + "）");
        safeClick(band.x, band.y, 5, true);
        return true;
    }
    // 只有已确认是福袋弹窗，才允许几何兜底
    log("点击[一键发表评论]（几何兜底 50%W,90.5%H）");
    safeClick(Math.floor(W * 0.5), Math.floor(H * C.joinBtnY), 5, true);
    return true;
}

function clickFanClub(d) {
    for (let i = 0; i < d.items.length; i++) {
        let t = d.items[i].text;
        if (t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("加入粉丝团") !== -1) {
            log("自动点击[" + t + "]（将消耗 1 抖币）");
            safeClick(d.items[i].x, d.items[i].y, 5, true);
            pauseSleep(1300);
            let sub = ocrRegion(0, Math.floor(H * 0.30), W, Math.floor(H * 0.42), 1.0);
            for (let k = 0; k < sub.length; k++) {
                let st = sub[k].text;
                if (st.indexOf("确认") !== -1 || st.indexOf("同意") !== -1 || st.indexOf("立即加入") !== -1) {
                    safeClick(sub[k].x, sub[k].y, 5, true);
                    pauseSleep(1000);
                    break;
                }
            }
            return true;
        }
    }
    return false;
}

function verifyJoined(room, bag) {
    let d = readPopupDetail(bag ? bag.remainSec : 0);
    if (d.joined) return true;
    let b = findFudai(true, 0);
    if (b && b.state === "joined") return true;
    return false;
}

function joinFlow(room, bag) {
    room.flowCount = (room.flowCount || 0) + 1;
    if (!bag) bag = waitBagInRoom(room);
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("▶ 开始报名 [" + room.name + "] 剩余 " + fmtSec(rem) + " 奖品:" + (room.prizeText || "未知") + "（第 " + room.flowCount + " 轮）");

    for (let attempt = 1; attempt <= 3; attempt++) {
        waitIfPaused();

        let opened = ensurePopupOpen(room, bag);
        if (opened === "COUPON") continue;
        if (opened !== "OK") {
            log("第 " + attempt + " 次：弹窗没打开，重试");
            continue;
        }

        let d = readPopupDetail(bag ? bag.remainSec : 0);
        if (!d.isFudai) {
            log("第 " + attempt + " 次：不是福袋弹窗，关闭");
            closePopup();
            continue;
        }
        if (d.minSec > 0) {
            let e2 = Date.now() + d.minSec * 1000;
            if (room.endAt <= 0) {
                room.endAt = e2;
                if (!room.bagKey) room.bagKey = room.key + "#" + Math.round(room.endAt / 1000);
            } else {
                // 弹窗上的“后开奖”最准 → 直接以它为准
                let diff = Math.round((e2 - room.endAt) / 1000);
                if (Math.abs(diff) >= 3) log("以弹窗时间为准校正 " + diff + " 秒");
                room.endAt = e2;
            }
        }
        if (d.joined) {
            room.isJoined = true;
            room.joinedAt = Date.now();
            countJoinOnce(room, "弹窗回读：任务已完成");
            closePopup();
            return true;
        }

        if (room.prizeOK === null && storage.get("onlyTargetPrize", true)) {
            let src2 = d.prizeText || d.full;
            let j2 = judgePrize(src2);
            room.prizeOK = j2.target;
            room.prizeText = (d.prizeText || "").slice(0, 24);
            log("[" + room.name + "] 报名前奖品判定 " + (j2.target ? "✅目标" : "❌非目标") + " | " + j2.reason + " | " + room.prizeText);
            if (!j2.target) {
                closePopup();
                log("[" + room.name + "] 非鱼竿福袋，放弃报名");
                return false;
            }
        }

        let fcMode = storage.get("fanClubMode", "off");
        if (d.fanClubBtn) {
            if (fcMode === "auto") {
                clickFanClub(d);
                let d2 = readPopupDetail(bag ? bag.remainSec : 0);
                if (d2.joined) {
                    room.isJoined = true;
                    room.joinedAt = Date.now();
                    countJoinOnce(room, "加入粉丝团后回读已报名");
                    closePopup();
                    return true;
                }
                d = d2;
            } else if (!d.hasCommentBtn) {
                // 粉丝团是唯一障碍（弹窗里没有“一键发表评论”），当前策略又是不花钱 → 跳过
                log("该福袋只能靠加入粉丝团完成，当前策略=跳过 → 放弃本房");
                room.needFanClub = true;
                closePopup();
                return false;
            } else {
                log("弹窗含粉丝团任务，但仍有「一键发表评论」→ 先按评论完成");
            }
        }

        clickJoinButton(d);
        pauseSleep(random(1600, 2300));

        if (verifyJoined(room, bag)) {
            room.isJoined = true;
            room.joinedAt = Date.now();
            countJoinOnce(room, "点击后回读确认");
            closePopup();
            return true;
        }
        log("第 " + attempt + " 次：点击后回读未通过（网络慢或按钮未命中），重试");
        closePopup();
        pauseSleep(400);
    }

    log("⚠ [" + room.name + "] 3 次报名都没通过校验，记为待补报（不计数）");
    room.joinFailedAt = Date.now();
    return false;
}

// ==================== 9. 奖品判定 ====================

const PRIZE_BLACK_BASE = ["竿包", "杆包", "竿袋", "杆袋", "竿架", "杆架", "支架", "炮台", "抄网", "鱼护",
    "护包", "浮漂", "漂盒", "鱼线", "线组", "主子线", "鱼钩", "饵料", "小药", "钓椅",
    "钓凳", "钓伞", "钓箱", "钓台", "竿稍", "竿梢", "漂座", "铅皮", "八字环", "鱼桶",
    "鱼篓", "毛巾", "手套", "袖套", "帽子", "防晒", "眼镜", "水杯", "头灯", "夜钓灯",
    "鸡蛋", "大米", "白酒", "洗衣液", "雨衣", "雨伞", "坐垫", "椅子", "鱼饵", "窝料",
    "饵", "钩", "伞", "包"];

const PRIZE_STRONG = ["钓竿", "鱼竿", "手竿", "台钓竿", "综合竿", "大物竿", "鲤竿", "鲫竿",
    "战斗竿", "路亚竿", "海竿", "矶竿", "筏竿", "中通竿", "并继竿", "振出竿",
    "溪流竿", "前打竿", "谷麦竿", "长节竿", "短节竿", "轻量竿", "超轻竿", "高碳竿"];

const PRIZE_RE = /(钓|鱼|手|台|鲤|鲫|综|大物|战斗|路亚|海|矶|筏|中通|并继|振出|溪流|前打|谷麦|长节|短节|轻量|超轻|高碳|巨物|黑坑|竞技|野钓)(竿|杆)/;

function normalizePrize(t) {
    let s = String(t || "");
    s = s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 65248);
    });
    s = s.replace(/[杆笮竽筀]/g, "竿");
    s = s.replace(/[：:，,。.、;；!！?？\-—_~·|\\/()（）\[\]【】"'“”‘’<>]/g, "");
    s = s.replace(/\s+/g, "");
    return s;
}

function judgePrize(prizeText) {
    let raw = String(prizeText || "");
    let s = normalizePrize(raw);
    let res = { target: false, reason: "", hit: "", text: raw };

    if (s.length < 1) {
        if (storage.get("unknownAsTarget", true)) { res.target = true; res.reason = "未读到奖品 → 按目标处理"; }
        else res.reason = "未读到奖品 → 跳过";
        return res;
    }

    // 黑名单：整词剔除后再判定（避免「竿包」被当成「竿」）
    let blacks = [];
    for (let i = 0; i < PRIZE_BLACK_BASE.length; i++) blacks.push(PRIZE_BLACK_BASE[i]);
    let extraB = String(storage.get("prizeBlackWords", "") || "").split(/[,，]/);
    for (let i = 0; i < extraB.length; i++) {
        let e = normalizePrize(extraB[i]);
        if (e.length >= 1) blacks.push(e);
    }
    let cleaned = s;

    // 中文商品名把「品类词」放在结尾：结尾是配件 → 一定不是鱼竿
    // 例：「鱼竿支架」「汉鼎竿包」「钓伞」「鱼护」都要判死，避免被前半段的「鱼竿」带偏
    let tailAcc = "";
    for (let i = 0; i < blacks.length; i++) {
        let b = blacks[i];
        if (!b) continue;
        if (s.length >= b.length && s.slice(s.length - b.length) === b) {
            if (b.length > tailAcc.length) tailAcc = b;
        }
    }
    if (tailAcc) {
        res.reason = "结尾是配件[" + tailAcc + "]";
        return res;
    }

    for (let i = 0; i < blacks.length; i++) {
        let b = blacks[i];
        if (b && cleaned.indexOf(b) !== -1) cleaned = cleaned.split(b).join("|");
    }

    // 白名单（用户自定义，>=2 字）
    let whites = [];
    let extraW = String(storage.get("prizeWhiteWords", "") || "").split(/[,，]/);
    for (let i = 0; i < extraW.length; i++) {
        let e = normalizePrize(extraW[i]);
        if (e.length >= 2) whites.push(e);
    }

    let segs = cleaned.split("|");
    for (let i = 0; i < segs.length; i++) {
        let seg = segs[i];
        if (!seg || seg.length < 1) continue;

        for (let k = 0; k < PRIZE_STRONG.length; k++) {
            if (seg.indexOf(PRIZE_STRONG[k]) !== -1) {
                res.target = true; res.hit = PRIZE_STRONG[k]; res.reason = "命中强词[" + PRIZE_STRONG[k] + "]";
                return res;
            }
        }
        for (let k = 0; k < whites.length; k++) {
            if (seg.indexOf(whites[k]) !== -1) {
                res.target = true; res.hit = whites[k]; res.reason = "命中自定义词[" + whites[k] + "]";
                return res;
            }
        }
        let m = seg.match(PRIZE_RE);
        if (m) {
            res.target = true; res.hit = m[0]; res.reason = "命中结构[" + m[0] + "]";
            return res;
        }
    }

    // 弱命中：剔除黑名单后仍残留独立的“竿”字
    if (storage.get("weakRodAsTarget", true)) {
        for (let i = 0; i < segs.length; i++) {
            if (segs[i] && segs[i].indexOf("竿") !== -1) {
                res.target = true; res.hit = "竿(弱)"; res.reason = "弱命中[单个竿字]";
                return res;
            }
        }
    }

    res.reason = "非目标";
    return res;
}

// ==================== 10. 房间模型与福袋状态 ====================

function newRoom(name, pos) {
    let nm = cleanName(name) || name;
    return {
        name: nm,
        key: roomKey(nm),
        pos: pos,
        bagKey: "",
        endAt: 0,
        joinTargetSec: 0,
        prizeOK: null,
        prizeText: "",
        bagState: "UNKNOWN",     // UNKNOWN=还没看过 / SEEN=有袋在倒计时 / REVISIT=刚开奖待回访新袋 / NONE=确认没有
        noneUntil: 0,
        isJoined: false,
        joinedAt: 0,
        countedBagKey: "",
        winBagKey: "",
        needFanClub: false,
        joinFailedAt: 0,
        flowCount: 0,
        couponXs: [],
        visitCount: 0,
        lastCheckedAt: 0,
        lastSeenAt: 0,
        drewAt: 0
    };
}

function findRoomByName(name) {
    if (!name) return null;
    for (let i = 0; i < rooms.length; i++) {
        if (sameShop(name, rooms[i].name)) return rooms[i];
    }
    return null;
}

function getOrCreateRoom(name, pos) {
    let r = findRoomByName(name);
    if (r) { if (pos >= 0) r.pos = pos; return r; }
    r = newRoom(name, pos);
    rooms.push(r);
    return r;
}

function indexInOrder(name) {
    if (!name) return -1;
    for (let i = 0; i < order.length; i++) {
        if (sameShop(name, order[i])) return i;
    }
    return -1;
}

function syncOrder(seen, d) {
    if (!seen) return;
    d = d || 1;
    if (order.length === 0) { order.push(seen); curPos = 0; curName = seen; return; }
    if (curPos >= 0 && curPos < order.length && sameShop(seen, order[curPos])) {
        order[curPos] = seen; curName = seen; return;
    }
    let idx = indexInOrder(seen);
    if (idx !== -1) {
        if (curPos >= 0) {
            if (idx > curPos) order.splice(curPos + 1, idx - curPos - 1);
            else if (idx < curPos) order.splice(idx + 1, curPos - idx - 1);
        }
        curPos = idx; curName = seen; return;
    }
    if (curPos < 0) { order.push(seen); curPos = order.length - 1; curName = seen; return; }

    if (d > 0) {
        let at = curPos + 1;
        if (at < order.length) {
            if (!sameShop(order[at], seen)) {
                log("位置 " + (at + 1) + " 的房间变化: " + order[at] + " → " + seen);
                order[at] = seen;
            }
        } else order.push(seen);
        curPos = at;
    } else {
        order.splice(curPos, 0, seen);
    }
    curName = seen;
}

// 清掉 order 里不像店名的假记录（例如启动时误读到 AutoJs 界面产生的），并修正游标
function compactOrder() {
    let removed = 0;
    for (let i = order.length - 1; i >= 0; i--) {
        if (isPlausibleTitle(order[i])) continue;
        log("清掉无效房间记录: " + order[i]);
        order.splice(i, 1);
        if (curPos > i) curPos--;
        else if (curPos === i) curPos = -1;
        removed++;
    }
    if (removed > 0 && curName && !isPlausibleTitle(curName)) curName = "";
    return removed;
}

function joinWindowOf(room) {
    if (!room.joinTargetSec || room.joinTargetSec <= 0) {
        let a = parseInt(storage.get("joinMinSec", 40), 10) || 40;
        let b = parseInt(storage.get("joinMaxSec", 55), 10) || 55;
        if (a > b) { let t = a; a = b; b = t; }
        room.joinTargetSec = random(a, b);
    }
    return room.joinTargetSec;
}

function syncBag(room, endAt) {
    let now = Date.now();
    if (!endAt || endAt <= now) return false;
    // 倒计时离谱（超过 45 分钟）→ 当作识别错误
    if (endAt - now > 45 * 60000) return false;

    // 同一袋：绝对值相差 90 秒内，且旧袋还没彻底结束 → 只校时
    if (room.endAt > 0 && room.endAt > now - 20000 && Math.abs(endAt - room.endAt) <= 90000) {
        room.endAt = endAt;
        room.lastSeenAt = now;
        room.bagState = "SEEN";
        return false;
    }

    // 新袋
    room.endAt = endAt;
    room.bagKey = room.key + "#" + Math.round(endAt / 1000);
    room.joinTargetSec = 0;
    room.isJoined = false;
    room.joinedAt = 0;
    room.prizeOK = null;
    room.prizeText = "";
    room.needFanClub = false;
    room.joinFailedAt = 0;
    room.flowCount = 0;
    room.bagState = "SEEN";
    room.lastSeenAt = now;
    joinWindowOf(room);
    return true;
}

function resetRoomBag(room) {
    room.bagKey = "";
    room.endAt = 0;
    room.joinTargetSec = 0;
    room.prizeOK = null;
    room.prizeText = "";
    room.isJoined = false;
    room.joinedAt = 0;
    room.flowCount = 0;
    room.bagState = "UNKNOWN";
}

/**
 * 标记为「待回访新福袋」：这间房刚开过奖、新袋还没抓到，换房前先挂上这个状态。
 * 45 秒后调度器会优先回访它（不会立刻原地打转，也不会把它判成“没有福袋”）。
 */
function markNeedRevisit(room, why) {
    if (!room) return;
    let was = room.bagState;
    room.bagState = "REVISIT";
    room.lastCheckedAt = Date.now();
    room.noneUntil = Date.now() + 45000;
    if (was !== "REVISIT") {
        log("[" + room.name + "] 标记「待回访新福袋」" + (why ? "：" + why : "") + "，45 秒后可回访");
    }
}

function judgeRoomPrize(room, bag) {
    let hasTime = room.endAt > Date.now() + 5000;

    // 已确认非目标 → 不用再开弹窗
    if (room.prizeOK === false) return false;
    // 已经是目标且时间也有 → 不用重复开
    if (room.prizeOK === true && hasTime) return true;
    // 已经是目标但缺时间（左上角只显示“待参与/已参与”）→ 开弹窗补时间，但 20 秒内最多补一次
    if (room.prizeOK === true && !hasTime) {
        let nowT = Date.now();
        if (nowT - (room.lastTimeTryAt || 0) < 20000) return true;
        room.lastTimeTryAt = nowT;
    }

    if (room.prizeOK === null && !storage.get("onlyTargetPrize", true)) {
        room.prizeOK = true;
        room.prizeText = "未开启过滤";
        return true;
    }

    let opened = ensurePopupOpen(room, bag);
    if (opened !== "OK") {
        if (room.prizeOK === true) return true;   // 只是想补时间，打不开就算了
        let asTarget = storage.get("unknownAsTarget", true);
        room.prizeOK = asTarget ? true : false;
        room.prizeText = "";
        log("[" + room.name + "] 弹窗打不开(" + opened + ") → " + (asTarget ? "按目标处理" : "按非目标跳过"));
        return room.prizeOK;
    }

    let d = readPopupDetail(bag ? bag.remainSec : 0);
    if (d.joined) {
        room.isJoined = true;
        room.joinedAt = Date.now();
        countJoinOnce(room, "弹窗显示已报名");
        closePopup();
        room.prizeOK = true;
        room.prizeText = "已报名";
        return true;
    }
    if (d.minSec > 0) {
        let e2 = Date.now() + d.minSec * 1000;
        if (room.endAt <= 0) {
            room.endAt = e2;
            if (!room.bagKey) room.bagKey = room.key + "#" + Math.round(room.endAt / 1000);
            log("[" + room.name + "] 从弹窗读到开奖时间 " + fmtSec(d.minSec));
        } else {
            // 弹窗上的“后开奖”最准 → 直接以它为准
            let diff = Math.round((e2 - room.endAt) / 1000);
            if (Math.abs(diff) >= 3) log("以弹窗时间为准校正 " + diff + " 秒");
            room.endAt = e2;
        }
    } else if (!hasTime) {
        log("[" + room.name + "] 弹窗里也没读到开奖时间，稍后再试");
        closePopup();
        return room.prizeOK === true ? true : false;
    }

    // 奖品已经判过，这次只是来补时间的 → 直接结束
    if (room.prizeOK === true) {
        closePopup();
        return true;
    }

    let fcMode = storage.get("fanClubMode", "off");
    if (d.fanClubBtn && !d.hasCommentBtn && fcMode !== "auto") {
        room.needFanClub = true;
        room.prizeOK = false;
        room.prizeText = "需粉丝团";
        log("[" + room.name + "] 只能靠加入粉丝团完成 → 跳过（模式=" + fcMode + "）");
        closePopup();
        return false;
    }

    let src = d.prizeText;
    if (!src || src.length < 1) src = d.full;
    let j = judgePrize(src);
    room.prizeOK = j.target;
    room.prizeText = (d.prizeText || "").slice(0, 24);
    log("[" + room.name + "] 奖品判定 " + (j.target ? "✅ 目标" : "❌ 非目标") + " | " + j.reason + " | " + room.prizeText);
    closePopup();
    return room.prizeOK;
}

function travelCostSec(target) {
    let ti = indexInOrder(target.name);
    let steps = 2;
    if (ti !== -1 && curPos !== -1) steps = Math.abs(ti - curPos);
    let per = 1.7;
    let settle = (target.bagState === "SEEN") ? 3.0 : 10.0;
    return steps * per + settle;
}

function chooseNext(cur) {
    let now = Date.now();

    // 【硬规则】当前房间的福袋只剩 60 秒就不许走（除非已确认是非目标袋、或已经报名了）
    if (cur && !cur.isJoined && cur.prizeOK !== false && cur.endAt > now && (cur.endAt - now) <= 60000) {
        return { action: "STAY", room: cur, rem: (cur.endAt - now) / 1000, cost: 0 };
    }

    let cands = [];
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (isBadRoom(r.key)) continue;
        if (!r.endAt || r.endAt <= now + 8000) continue;
        if (r.prizeOK !== true) continue;
        if (r.isJoined) continue;
        if ((r.flowCount || 0) >= 2) continue;
        let rem = (r.endAt - now) / 1000;
        if (rem > 2700) continue;
        let cost = travelCostSec(r);
        let isCur = cur && sameShop(r.name, cur.name);
        // 当前所在的房间不设“来得及时”门槛，避免开奖前 20 秒反而被调度走
        if (!isCur && rem - cost < 18) continue;
        cands.push({ room: r, rem: rem, cost: cost, score: rem - cost, isCur: isCur });
    }
    cands.sort(function (a, b) { return a.score - b.score; });
    if (cands.length > 0) {
        let best = cands[0];
        // 当前房就是最近目标：只“留”，不“追”
        if (best.isCur) {
            return { action: "STAY", room: best.room, rem: best.rem, cost: best.cost };
        }
        return { action: "GO", room: best.room, rem: best.rem, cost: best.cost };
    }
    if (storage.get("rescanUnknown", true)) {
        let u = pickRescanRoom(cur);
        if (u) return { action: "RESCAN", room: u, rem: 0, cost: 0 };
    }
    return { action: "IDLE", room: null, rem: 0, cost: 0 };
}

// 除当前房以外，有没有“马上要开奖的目标袋”
function hasImminentDraw(exceptRoom, sec) {
    let now = Date.now();
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (exceptRoom && r.key === exceptRoom.key) continue;
        if (r.isJoined) continue;
        if (r.prizeOK === false) continue;
        if (r.endAt <= now) continue;
        if ((r.endAt - now) / 1000 <= sec) return r;
    }
    return null;
}

// 空闲时挑一间“最久没看过”的房间去补一眼（包括被判成“没有福袋”的），但必须保证能赶回来
function pickStalestRoom(cur, remSec) {
    let now = Date.now();
    let best = null, bestStale = 0;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r || !cur) continue;
        if (r.key === cur.key) continue;
        if (r.isJoined) continue;
        if (r.endAt > now && r.prizeOK === true) continue;   // 已经有确定时间的交给调度器
        let cost = travelCostSec(r) * 2 + 20;
        if (remSec < cost + 60) continue;                    // 时间不够来回就别去
        let stale = now - (r.lastCheckedAt || 0);
        if (stale < 45000) continue;                         // 45 秒内刚看过就别去了
        if (stale > bestStale) { bestStale = stale; best = r; }
    }
    return best;
}

function pickRescanRoom(cur) {
    let now = Date.now();
    let best = null, bestScore = -1e9;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r) continue;
        if (sameShop(r.name, cur.name)) continue;
        if (r.endAt > now && r.prizeOK === true) continue;
        let unknown = (r.bagState === "UNKNOWN" || r.bagState === "REVISIT");
        let stale = now - (r.lastCheckedAt || 0);
        if (!unknown && stale < 60000) continue;
        if (r.bagState === "NONE" && r.noneUntil > now) continue;
        if (r.bagState === "REVISIT" && r.noneUntil > now) continue;
        let dist = 1;
        let ti = indexInOrder(r.name);
        if (ti !== -1 && curPos !== -1) dist = Math.abs(ti - curPos);
        let score = (unknown ? 1000 : 0) + stale / 1000 - dist * 20;
        if (score > bestScore) { bestScore = score; best = r; }
    }
    return best;
}

// 去掉 order 里“同一间房”的重复条目（同品牌前两位、户外状态相同即视为同一间）
function dedupeOrder() {
    if (order.length < 2) return;
    for (let i = order.length - 1; i >= 0; i--) {
        for (let j = 0; j < i; j++) {
            if (sameShop(order[i], order[j])) {
                log("合并重复房间记录: " + order[i] + " → " + order[j]);
                if (curPos === i) curPos = j;
                else if (curPos > i) curPos--;
                order.splice(i, 1);
                break;
            }
        }
    }
}

// ==================== 11. 页面与导航 ====================

function isLiveList() {
    try {
        let n = textContains("正在直播").boundsInside(0, 0, W, Math.floor(H * 0.16)).findOne(50);
        if (n) return true;
    } catch (e) { }
    let items = ocrRegion(Math.floor(W * 0.28), Math.floor(H * 0.028), Math.floor(W * 0.44), Math.floor(H * 0.062), 1.0);
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text;
        if (t.indexOf("正在直播") !== -1) return true;
    }
    return false;
}

function readTitle() {
    // 1) 先用无障碍节点读店名：节点里的文字是精确的，不会把“领路人官方旗舰店”读成“领铃方店”
    try {
        let nodes = className("android.widget.TextView").boundsInside(
            0, Math.floor(H * 0.015), Math.floor(W * 0.70), Math.floor(H * 0.105)).find();
        if (nodes && nodes.length) {
            let best = "", bestScore = 0;
            for (let i = 0; i < nodes.length; i++) {
                let t = "";
                try { t = nodes[i].text() || ""; } catch (e) { continue; }
                if (isNoiseTitle(t)) continue;
                let nm = cleanName(t);
                if (!isPlausibleTitle(nm)) continue;
                // 按“像一个完整店名”打分：以“店”结尾 +3，含 旗舰/官方/户外 +2
                let sc = 0;
                if (/旗舰店$|专卖店$|专营店$|官方店$|渔具店$|钓具店$|店$/.test(nm)) sc += 3;
                if (nm.indexOf("旗舰") !== -1 || nm.indexOf("官方") !== -1 || nm.indexOf("户外") !== -1) sc += 2;
                sc += Math.min(nm.length, 10) / 10;
                if (sc > bestScore) { bestScore = sc; best = nm; }
            }
            if (best) return canonicalTitle(best);
        }
    } catch (e) { }

    // 2) 节点读不到再走 OCR
    let L = Math.floor(W * C.titleL);
    let T = Math.floor(H * C.titleT);
    let Wd = Math.floor(W * C.titleW);
    let Hd = Math.floor(H * C.titleH);
    let items = ocrRegion(L, T, Wd, Hd, 1.35);
    let s = "";
    for (let i = 0; i < items.length; i++) {
        if (isNoiseTitle(items[i].text)) continue;
        s += items[i].text;
    }
    let nm = cleanName(s);
    // 不像店名的直接丢弃（比如读到了 AutoJs 界面或别的 App 的文字）
    if (!isPlausibleTitle(nm)) return "";
    return canonicalTitle(nm);
}

// 把“同品牌但字被读错”的标题归并到已知房间名，避免列表里出现同一间房的两个条目
function canonicalTitle(nm) {
    if (!nm) return "";
    let r = findRoomByName(nm);
    if (r) return r.name;
    let outT = nm.indexOf("户外") !== -1;
    let p2 = nm.slice(0, 2);
    if (p2.length < 2) return nm;
    for (let i = 0; i < rooms.length; i++) {
        let k = rooms[i];
        if (!k || !k.name) continue;
        let outK = k.name.indexOf("户外") !== -1;
        if (outT !== outK) continue;
        if (k.name.slice(0, 2) === p2) return k.name;
    }
    return nm;
}

function ensureLiveList() {
    if (isLiveList()) return true;
    // 有弹窗挡着时先关弹窗，别直接点右上角 X 把直播间关了
    if (popupStillOpen()) {
        closePopupSmart(false);
        pauseSleep(450);
        if (isLiveList()) return true;
    }
    // 【关键】只要还能读到店名，就说明还在直播间里 → 绝不点右上角 X
    if (readTitle()) {
        log("还能读到店名，判定仍在直播间，取消点 X");
        return false;
    }
    log("读不到店名且不像列表页，点右上角 X 退出直播间");
    for (let i = 0; i < 3; i++) {
        safeClick(Math.floor(W * C.closeBtnX), Math.floor(H * C.closeBtnY), 3, true);
        pauseSleep(1000);
        if (isLiveList()) return true;
        // 已经回到某个直播间里了，就别再点 X
        if (readTitle()) break;
    }
    try { back(); } catch (e) { }
    pauseSleep(1200);
    return isLiveList();
}

function enterFirstRoomFromList() {
    let pts = [[0.25, 0.32], [0.75, 0.32], [0.25, 0.55], [0.75, 0.55], [0.25, 0.75]];
    for (let i = 0; i < pts.length; i++) {
        safeClick(Math.floor(W * pts[i][0]), Math.floor(H * pts[i][1]), 8, true);
        pauseSleep(1500);
        if (!isLiveList()) return true;
    }
    return false;
}

function setFloatyVisible(v) {
    if (!floatWindow) return;
    try {
        ui.run(function () {
            try {
                if (!floatWindow) return;
                if (v) {
                    floatWindow.setPosition(Math.floor(W * 0.58), Math.floor(H * 0.20));
                    floatWindow.setTouchable(true);
                } else {
                    floatWindow.setPosition(-1000, -1000);
                    floatWindow.setTouchable(false);
                }
            } catch (e) { }
        });
    } catch (e) { }
    pauseSleep(v ? 120 : 300);
}

function buildCards(items) {
    let lines = [];
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text;
        if (!t || t.length < 2) continue;
        if (t.indexOf("正在直") !== -1 || t.indexOf("直播中") !== -1 || t.indexOf("没有更多") !== -1) continue;
        lines.push({ text: t, x: items[i].x, y: items[i].y });
    }
    let left = [], right = [];
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].x < W * 0.5) left.push(lines[i]); else right.push(lines[i]);
    }
    let out = [];
    let cols = [{ arr: left, cx: Math.floor(W * 0.25) }, { arr: right, cx: Math.floor(W * 0.75) }];
    for (let ci = 0; ci < cols.length; ci++) {
        let arr = cols[ci].arr;
        arr.sort(function (a, b) { return a.y - b.y; });
        let group = null;
        for (let i = 0; i < arr.length; i++) {
            if (!group) { group = { lines: [arr[i].text], minY: arr[i].y, maxY: arr[i].y }; continue; }
            if (arr[i].y - group.maxY < H * 0.10) {
                group.lines.push(arr[i].text);
                group.maxY = arr[i].y;
            } else {
                out.push({ text: group.lines.join(" "), cx: cols[ci].cx, cy: Math.max(Math.floor(H * C.listCardTop), group.minY - 40) });
                group = { lines: [arr[i].text], minY: arr[i].y, maxY: arr[i].y };
            }
        }
        if (group) out.push({ text: group.lines.join(" "), cx: cols[ci].cx, cy: Math.max(Math.floor(H * C.listCardTop), group.minY - 40) });
    }
    out.sort(function (a, b) { return a.cy - b.cy; });
    return out;
}

function scanListCards() {
    let items = [];
    setFloatyVisible(false);
    try {
        let top = Math.floor(H * C.listTop);
        let hh = Math.floor(H * C.listH);
        let half = Math.floor(W * 0.5);
        let l = ocrRegion(0, top, half, hh, 1.0);
        let r = ocrRegion(half, top, W - half, hh, 1.0);
        items = l.concat(r);
    } catch (e) {
    } finally {
        setFloatyVisible(true);
    }
    return buildCards(items);
}

function scrollListToTop() {
    for (let i = 0; i < 5; i++) {
        try {
            let n = textContains("直播中").boundsInside(0, Math.floor(H * 0.08), Math.floor(W * 0.42), Math.floor(H * 0.18)).findOne(40);
            if (n) return true;
        } catch (e) { }
        let res = ocrRegion(0, Math.floor(H * 0.09), Math.floor(W * 0.36), Math.floor(H * 0.070), 1.0);
        let hit = false;
        for (let k = 0; k < res.length; k++) if (res[k].text.indexOf("直播中") !== -1) hit = true;
        if (hit) return true;
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.34), Math.floor(W * 0.5), Math.floor(H * 0.72), 520);
        pauseSleep(800);
    }
    return false;
}

function atListBottom() {
    try { if (textContains("暂时没有更多了").findOne(40)) return true; } catch (e) { }
    let res = ocrRegion(Math.floor(W * 0.25), Math.floor(H * 0.86), Math.floor(W * 0.5), Math.floor(H * 0.12), 1.0);
    for (let i = 0; i < res.length; i++) {
        if (res[i].text.indexOf("没有更多") !== -1 || res[i].text.indexOf("暂时没有") !== -1) return true;
    }
    return false;
}

function enterFromListByName(targetName) {
    if (!ensureLiveList()) return false;
    scrollListToTop();
    let rewound = false;
    for (let page = 0; page < 7; page++) {
        waitIfPaused();
        // 1) 无障碍节点
        let brand = cleanName(targetName).slice(0, 2);
        let nodes = null;
        try { nodes = textContains(brand).find(); } catch (e) { }
        if (nodes && nodes.length) {
            for (let i = 0; i < nodes.length; i++) {
                let t = "";
                try { t = (nodes[i].text() || "") + " " + (nodes[i].desc() || ""); } catch (e) { continue; }
                if (!sameShop(t, targetName)) continue;
                let b;
                try { b = nodes[i].bounds(); } catch (e) { continue; }
                let cx = (b.centerX() < W * 0.5) ? Math.floor(W * 0.25) : Math.floor(W * 0.75);
                let cy = Math.max(Math.floor(H * 0.18), b.centerY() - 50);
                safeClick(cx, cy, 8, true);
                pauseSleep(1200);
                if (!isLiveList()) { log("列表节点命中并进入: " + targetName); return true; }
            }
        }
        // 2) OCR 卡片
        let cards = scanListCards();
        for (let i = 0; i < cards.length; i++) {
            if (!sameShop(cards[i].text, targetName)) continue;
            safeClick(cards[i].cx, cards[i].cy, 8, true);
            pauseSleep(1200);
            if (!isLiveList()) { log("列表OCR命中并进入: " + targetName); return true; }
        }
        // 3) 翻页
        if (atListBottom()) {
            if (!rewound) { rewound = true; scrollListToTop(); continue; }
            break;
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        pauseSleep(900);
    }
    log("列表里没找到: " + targetName);
    return false;
}

function slideOne(dirn) {
    waitIfPaused();
    let before = readTitle();
    if (isFudaiPopupOpenFast()) closePopup();
    swipeOne(dirn);
    dropFrame();
    pauseSleep(random(780, 1080));
    let name = readTitle();
    // 没读到、或还是原来那间（可能是动画没结束）→ 再等一会儿重读，避免误判“没翻页”
    if (!name || (before && sameShop(name, before))) {
        pauseSleep(650);
        name = readTitle();
    }
    return name;
}

function isFudaiPopupOpenFast() {
    try {
        if (textContains("一键发表评论").findOne(30)) return true;
    } catch (e) { }
    let top = Math.floor(H * C.popupTop);
    let items = ocrRegion(0, top, W, Math.floor(H * C.popupH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    let hit = 0;
    for (let k = 0; k < STRUCT_KWS.length; k++) if (full.indexOf(STRUCT_KWS[k]) !== -1) hit++;
    return hit >= 2;
}

function travelTo(targetName) {
    log("→ 前往 " + shortName(targetName));
    for (let step = 0; step < 10; step++) {
        waitIfPaused();
        let here = readTitle();
        if (here && sameShop(here, targetName)) { log("到达: " + shortName(targetName)); return true; }
        if (!here && isLiveList()) {
            if (enterFromListByName(targetName)) return true;
            continue;
        }
        let d = dir;
        let ti = indexInOrder(targetName);
        let hi = here ? indexInOrder(here) : -1;
        if (ti !== -1 && hi !== -1 && ti !== hi) d = (ti > hi) ? 1 : -1;

        let after = slideOne(d);
        if (!after) continue;
        if (here && sameShop(after, here)) {
            let after2 = slideOne(-d);
            if (after2 && !sameShop(after2, here)) {
                dir = -d;
                syncOrder(after2, -d);
                if (sameShop(after2, targetName)) return true;
                continue;
            }
            log("上下滑都翻不了页（可能到关注流边界了），放弃这次前往，绝不点 X 退房");
            return false;
        }
        dir = d;
        syncOrder(after, d);
        if (sameShop(after, targetName)) return true;
    }
    return false;
}

// ==================== 12. 房间访问 / 报名 / 锁房 ====================

function waitBagInRoom(room, maxWaitMs) {
    let now = Date.now();
    room.visitCount++;
    let waitMs;
    let enterSec = parseInt(storage.get("enterWaitSec", 12), 10) || 12;
    if (room.bagState === "SEEN" && room.endAt > now) waitMs = 3500;
    else if (room.bagState === "NONE" && room.noneUntil > now) waitMs = 3500;
    else waitMs = enterSec * 1000;
    // 别的房间马上要开奖时，用短等待，别在这里耗 12 秒
    if (maxWaitMs && maxWaitMs > 0 && maxWaitMs < waitMs) waitMs = maxWaitMs;

    let start = Date.now();
    while (Date.now() - start < waitMs) {
        waitIfPaused();
        let b = findFudai(false, 0);
        if (b) {
            // 二次确认，防瞬时误识别（必须先丢弃旧帧，否则两次读的是同一张截图）
            pauseSleep(300);
            dropFrame();
            let b2 = findFudai(true, 0);
            if (!b2) continue;
            return b2;
        }
        if (isLoadingScreen()) { pauseSleep(800); continue; }
        pauseSleep(480);
    }
    return null;
}

function syncJoinedFromPill(room) {
    if (room.isJoined) return;
    if (Date.now() - room.joinedAt < 20000) return;
    room.isJoined = true;
    room.joinedAt = Date.now();
    countJoinOnce(room, "左上角显示已参与");
}

// -------------------- 结果弹窗 --------------------

function handleResult(room, force) {
    if (!room) return "NONE";
    let now = Date.now();
    if (!force) {
        if (room.endAt <= 0) return "NONE";
        if (now < room.endAt - 15000) return "NONE";
        if (now > room.endAt + 30000) return "NONE";
    }

    // 节点：我知道了
    let knowNode = null;
    try {
        knowNode = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.85)).findOne(40);
        if (!knowNode) knowNode = descContains("我知道了").findOne(40);
    } catch (e) { }

    let items = ocrRegion(0, Math.floor(H * C.resultTop), W, Math.floor(H * C.resultH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    full = full.split(" ").join("");

    // 领奖入口（强特征，不会出现在弹幕/券弹窗里）
    let winStrong = (full.indexOf("填写地址") !== -1 || full.indexOf("收货地址") !== -1 || full.indexOf("去填写") !== -1);

    // 中的如果是券/红包而不是实物鱼竿：快速关掉，不记中奖
    let hasCongrats = (full.indexOf("恭喜") !== -1 || full.indexOf("获得") !== -1 || full.indexOf("中奖") !== -1);
    let couponWin = !winStrong && (full.indexOf("券") !== -1 || full.indexOf("红包") !== -1 || full.indexOf("满减") !== -1) &&
        (hasCongrats || full.indexOf("去使用") !== -1);
    if (couponWin) {
        log("[" + room.name + "] 本轮中的是券/红包，不计入中奖，快速关闭换房");
        closeCouponPopup();
        return "COUPON";
    }
    // 弱特征必须和中奖语境同现，避免把「优惠券：立即领取」当成中奖
    let winWeak = (full.indexOf("立即领取") !== -1) &&
        (full.indexOf("中奖") !== -1 || full.indexOf("恭喜") !== -1 || full.indexOf("福袋") !== -1);
    let isWin = winStrong || winWeak;
    let isLose = (full.indexOf("未中奖") !== -1 || full.indexOf("好运在路上") !== -1 ||
        full.indexOf("没有中奖") !== -1 || full.indexOf("谢谢参与") !== -1 ||
        full.indexOf("等1人抽中") !== -1 || full.indexOf("差一点") !== -1);

    if (!isWin && !isLose && !knowNode) {
        // 注意：这里绝不能再“顺手关券弹窗”——弹幕里出现“领券”会被误判成券弹窗，
        // 然后去点下方那片区域，反而点到弹幕上弹出菜单。开奖窗口内只认强特征。
        return "NONE";
    }

    if (isWin) {
        if (!room.bagKey) room.bagKey = room.key + "#" + Math.round((room.endAt || Date.now()) / 1000);
        if (room.winBagKey !== room.bagKey) {
            room.winBagKey = room.bagKey;
            let n = (parseInt(storage.get("winCount", 0), 10) || 0) + 1;
            storage.put("winCount", n);
            refreshStatUI();
            log("🎉🎉 中奖! [" + room.name + "] 累计 " + n + " 次。已截图，请 24 小时内到抖音「消息」里领取");
            try {
                let sc = captureScreen();
                if (sc) {
                    files.ensureDir("/sdcard/DeepSeekFudai/shots/");
                    images.save(sc, "/sdcard/DeepSeekFudai/shots/win_" + shortName(room.name) + "_" + Date.now() + ".png");
                    sc.recycle();
                }
            } catch (e) { }
            try { device.vibrate(2500); } catch (e) { }
        }
        closeResultPopup(true);
        return "WIN";
    }

    log("[" + room.name + "] 本袋未中奖 / 结果已确认");
    closeResultPopup(true);
    return "LOSE";
}

// 找券弹窗下方那个圆圈 X 的 Y 坐标：在中间竖线上找“比上下都亮”的白圆点
function findBottomCircleXButtonY() {
    let f = getFrame(300);
    if (!f) return -1;
    let cx = Math.floor(W * 0.5);
    let y1 = Math.floor(H * 0.640);
    let y2 = Math.floor(H * 0.800);
    let bestY = -1, bestScore = 0;
    for (let y = y1; y <= y2; y += 2) {
        let c = 0;
        try { c = f.pixel(cx, y); } catch (e) { continue; }
        let br = (colors.red(c) + colors.green(c) + colors.blue(c)) / 3;
        if (br < 200) continue;
        let ct = 0, cb = 0;
        try { ct = f.pixel(cx, y - 16); cb = f.pixel(cx, y + 16); } catch (e) { }
        let bt = (colors.red(ct) + colors.green(ct) + colors.blue(ct)) / 3;
        let bb = (colors.red(cb) + colors.green(cb) + colors.blue(cb)) / 3;
        let score = br - (bt + bb) / 2;
        if (score > bestScore) { bestScore = score; bestY = y; }
    }
    return bestScore > 25 ? bestY : -1;
}

// 弹窗还在不在屏幕上（先用节点速判，再 OCR 兜底）
// loose=true 时把“券/红包类结果弹窗”也算进来（只有确实知道刚弹了券才这么用）
function popupStillOpen(loose) {
    try {
        if (textContains("一键发表评论").boundsInside(0, Math.floor(H * 0.4), W, H).findOne(30)) return true;
        if (textContains("我知道了").boundsInside(0, Math.floor(H * 0.2), W, Math.floor(H * 0.86)).findOne(30)) return true;
    } catch (e) { }
    let items = ocrRegion(0, Math.floor(H * C.popupTop), W, Math.floor(H * C.popupH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    full = full.split(" ").join("");
    let kws = ["超级福袋", "福袋奖品", "后开奖", "一键发表评论", "等1人抽中",
        "我知道了", "请勿离开直播间", "立即领取", "填写地址", "收货地址"];
    for (let i = 0; i < kws.length; i++) {
        if (full.indexOf(kws[i]) !== -1) return true;
    }
    if (loose) {
        let hasCoupon = (full.indexOf("券") !== -1 || full.indexOf("红包") !== -1 || full.indexOf("满减") !== -1);
        let hasAction = (full.indexOf("恭喜") !== -1 || full.indexOf("去使用") !== -1 ||
            full.indexOf("开心收下") !== -1 || full.indexOf("立即使用") !== -1);
        if (hasCoupon && hasAction) return true;
    }
    return false;
}

/**
 * 关弹窗：多个落点依次试，每点一次都回读验证，直到真的关上。
 * 顺序：我知道了节点 → X 文字 → 下方圆圈 X（券弹窗只能靠它） → 点空白 → 系统返回
 */
function closePopupSmart(aggressive, loose) {
    // 【安全】屏幕上根本没有弹窗时，绝不盲点底部（否则会点到弹幕、弹出“资料卡/喜欢”那个菜单）
    if (!popupStillOpen(loose)) return true;

    try {
        // 只在弹窗区域找，避免点到弹幕里的文字
        let n = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(60);
        if (n) {
            let b = n.bounds();
            safeClick(b.centerX(), b.centerY(), 5, true);
            pauseSleep(450);
            if (!popupStillOpen(loose)) return true;
        }
    } catch (e) { }

    let items = ocrRegion(0, Math.floor(H * 0.18), W, Math.floor(H * 0.66), 1.0);
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text;
        if (t.indexOf("我知道了") !== -1 || t.indexOf("知道了") !== -1 ||
            t === "×" || t === "X" || t.indexOf("关闭") !== -1) {
            safeClick(items[i].x, items[i].y, 5, true);
            pauseSleep(450);
            if (!popupStillOpen(loose)) return true;
        }
    }

    // 券弹窗（中间是“去使用”）点空白关不掉，必须点下面这个圆圈 X
    let ys = [];
    let py = findBottomCircleXButtonY();
    if (py > 0) ys.push(py);
    ys.push(Math.floor(H * 0.736), Math.floor(H * 0.723), Math.floor(H * 0.750));
    for (let i = 0; i < ys.length; i++) {
        if (!popupStillOpen(loose)) return true;
        safeClick(Math.floor(W * 0.5), ys[i], 5, true);
        pauseSleep(480);
        if (!popupStillOpen(loose)) return true;
    }

    safeClick(Math.floor(W * 0.5), Math.floor(H * 0.235), 8, true);
    pauseSleep(500);
    if (!popupStillOpen(loose)) return true;

    if (aggressive) {
        try { back(); } catch (e) { }
        pauseSleep(500);
    }
    let ok = !popupStillOpen(loose);
    if (!ok) log("⚠ 弹窗试了所有关闭点都没关掉，可能需要你手动点一下");
    return ok;
}

function closeResultPopup(aggressive) {
    return closePopupSmart(aggressive);
}

// 券/红包弹窗：交给统一的“多点验证”关闭逻辑（券弹窗点空白关不掉，必须点下面的圆圈 X）
function closeCouponPopup() {
    return closePopupSmart(false, true);
}

// -------------------- 锁房等开奖 --------------------

function lockUntilDraw(room) {
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("🔒 锁房等开奖 [" + room.name + "] 剩余 " + fmtSec(rem));
    updateFloaty("锁房:" + shortName(room.name) + " " + fmtSec(rem));

    let hardStop = Date.now() + 16 * 60 * 1000;
    while (Date.now() < hardStop) {
        waitIfPaused();
        let r = handleResult(room, false);
        if (r !== "NONE") {
            log("[" + room.name + "] 开奖: " + r);
            room.drewAt = Date.now();
            resetRoomBag(room);
            return;
        }

        let b = findFudai(true, 0);
        if (b) {
            if (b.remainSec >= 1) {
                let e2 = Date.now() + b.remainSec * 1000;
                if (room.endAt <= 0 || Math.abs(e2 - room.endAt) < 60000) room.endAt = e2;
            }
            if (b.state === "joined" && !room.isJoined) {
                room.isJoined = true;
                room.joinedAt = Date.now();
            }
            if (b.state === "pending" && room.isJoined && (Date.now() - room.joinedAt > 25000)) {
                log("⚠ 胶囊显示仍为「待参与」，尝试补报");
                room.isJoined = false;
                if (joinFlow(room, b)) continue;
            }
        }

        let left = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : 0;
        if (room.endAt > 0 && Date.now() > room.endAt + 20000) break;
        if (room.endAt > 0 && left < 8) {
            // 开奖瞬间，不做点赞/滑动
        } else {
            humanLike();
        }
        updateFloaty((room.isJoined ? "等开奖 " : "验证中 ") + fmtSec(Math.max(0, left)));
        pauseSleep(900);
    }

    // 补抓结果弹窗（别的房间要开奖就提前收手）
    let t2 = Date.now();
    while (Date.now() - t2 < 12000) {
        let u3 = hasImminentDraw(room, 35);
        if (u3) {
            log("[" + room.name + "] " + shortName(u3.name) + " 即将开奖，结果窗不等了");
            break;
        }
        let r2 = handleResult(room, true);
        if (r2 !== "NONE") break;
        pauseSleep(600);
    }
    room.drewAt = Date.now();
    resetRoomBag(room);
    log("[" + room.name + "] 本轮开奖处理完毕，继续巡查");
}

function postDrawRefresh(room) {
    if (isLiveList()) {
        log("[" + room.name + "] 开奖后已回到列表页，跳过原地强刷");
        markNeedRevisit(room, "开奖后掉到列表页");
        return false;
    }

    // 【关键】别的房间马上就要开奖 → 不等新袋，立刻过去（等新袋会错过另一间）
    let urgent = hasImminentDraw(room, 70);
    if (urgent) {
        log("[" + room.name + "] " + shortName(urgent.name) + " 只剩 " +
            fmtSec((urgent.endAt - Date.now()) / 1000) + "，不等新袋，立刻赶过去");
        markNeedRevisit(room, "赶去另一间开奖");
        return false;
    }

    log("[" + room.name + "] 开奖后强刷一次，找新福袋");
    let n0 = readTitle();
    slideOne(1);
    pauseSleep(600);
    let n1 = readTitle();
    if (n0 && n1 && !sameShop(n0, n1)) {
        slideOne(-1);
        pauseSleep(650);
    }

    let maxWait = (parseInt(storage.get("newBagWaitSec", 15), 10) || 15) * 1000;
    let start = Date.now();
    while (Date.now() - start < maxWait) {
        waitIfPaused();
        let u2 = hasImminentDraw(room, 70);
        if (u2) {
            log("[" + room.name + "] " + shortName(u2.name) + " 即将开奖，停止等新袋");
            markNeedRevisit(room, "赶去另一间开奖");
            return false;
        }
        let b = findFudai(true, 0);
        if (b && b.remainSec >= 2) {
            let isNew = syncBag(room, Date.now() + b.remainSec * 1000);
            if (isNew) {
                log("[" + room.name + "] 新福袋已出现，剩余 " + fmtSec(b.remainSec));
                judgeRoomPrize(room, b);
                return true;
            }
        }
        pauseSleep(1000);
    }
    markNeedRevisit(room, "等了 " + Math.round(maxWait / 1000) + " 秒新袋没出现");
    log("[" + room.name + "] 新福袋暂未出现，已挂「待回访」");
    return false;
}

// -------------------- 拟人点赞 --------------------

function humanLike() {
    if (!storage.get("randomLike", true)) return;
    if (Date.now() - lastLikeAt < 12000) return;
    if (random(1, 100) > 40) return;
    try { if (textContains("一键发表评论").findOne(20)) return; } catch (e) { }
    let b = findFudai(true, 0);
    if (b && b.remainSec > 0 && b.remainSec <= 5) return;
    lastLikeAt = Date.now();

    let zones = [[0.30, 0.41], [0.43, 0.54], [0.35, 0.48]];
    let z = zones[random(0, zones.length - 1)];
    let bx = random(Math.floor(W * z[0]), Math.floor(W * z[1]));
    let by = random(Math.floor(H * 0.37), Math.floor(H * 0.55));
    let n = random(2, 8);
    let cx = bx, cy = by;
    for (let i = 0; i < n; i++) {
        waitIfPaused();
        cx = Math.max(bx - 16, Math.min(bx + 16, cx + (random(0, 1) === 0 ? 1 : -1) * random(2, 7)));
        cy = Math.max(by - 16, Math.min(by + 16, cy + (random(0, 1) === 0 ? 1 : -1) * random(2, 7)));
        try { press(cx, cy, random(35, 70)); } catch (e) { }
        pauseSleep(random(80, 150));
    }
    pauseSleep(random(400, 800));
}

// ==================== 13. 悬浮窗 ====================

let lastFloatyStatus = "巡查中";
let tickerOn = false;

function updateFloaty(status) {
    if (status) lastFloatyStatus = status;
    renderFloaty();
}

// 悬浮窗渲染：时间按 endAt 实时算，所以每秒都会自己减少
function renderFloaty() {
    if (!floatWindow) return;
    let now = Date.now();
    let lines = [];
    let src = (order.length > 0) ? order : rooms;
    let total = Math.min(6, Math.max(src.length, 1));
    for (let i = 0; i < total; i++) {
        let item = src[i];
        let nm = (typeof item === "string") ? item : (item ? item.name : "");
        if (!nm) { lines.push((i + 1) + ". -"); continue; }
        let r = findRoomByName(nm);
        let isHere = curName && sameShop(nm, curName);
        // 显示房间全名（10 字以内），避免只看到半个名字认错房
        let s = (isHere ? "▶" : "") + (i + 1) + "." + dispName(nm);
        if (!r) { lines.push(s + "  ?"); continue; }
        if (r.isJoined && r.endAt > now) s += " " + fmtSec((r.endAt - now) / 1000) + "已报";
        else if (r.endAt > now) {
            s += " " + fmtSec((r.endAt - now) / 1000);
            if (r.prizeOK === true) s += "✔";
            else if (r.prizeOK === false) s += "✘";
            else s += "?";
        } else if (r.bagState === "NONE") s += " 无";
        else if (r.bagState === "REVISIT") s += " 待回访";
        else s += " 未知";
        lines.push(s);
    }
    let joined = parseInt(storage.get("joinCount", 0), 10) || 0;
    let bottom = isPaused ? "已暂停(点继续)" : ("已抢:" + joined + " | " + lastFloatyStatus);
    ui.run(function () {
        try {
            if (!floatWindow) return;
            let views = [floatWindow.fwL0, floatWindow.fwL1, floatWindow.fwL2, floatWindow.fwL3, floatWindow.fwL4, floatWindow.fwL5];
            for (let i = 0; i < views.length; i++) {
                if (i < lines.length) { views[i].setText(lines[i]); views[i].setVisibility(0); }
                else { views[i].setText(""); views[i].setVisibility(8); }
            }
            floatWindow.fwStat.setText(bottom);
        } catch (e) { }
    });
}

// 独立 1 秒心跳：主循环在忙（等弹窗/开奖）时，秒数也照样在跳
function startFloatyTicker() {
    if (tickerOn) return;
    tickerOn = true;
    threads.start(function () {
        while (tickerOn) {
            try { if (floatWindow) renderFloaty(); } catch (e) { }
            sleep(1000);
        }
    });
}

function stopFloatyTicker() { tickerOn = false; }

function initFloaty() {
    try {
        floatWindow = floaty.rawWindow(
            <frame bg="#CC000000" padding="5 4" cornerRadius="6dp">
                <vertical w="152dp" margin="0" padding="0">
                    <text text="DeepSeek v1-all" textColor="#7FD1FF" textSize="9sp" textStyle="bold" includeFontPadding="false"/>
                    <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>
                    <text id="fwL0" text="" textColor="#FFFFFF" textSize="9sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0 1px"/>
                    <text id="fwL1" text="" textColor="#FFFFFF" textSize="9sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <text id="fwL2" text="" textColor="#FFFFFF" textSize="9sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <text id="fwL3" text="" textColor="#FFFFFF" textSize="9sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <text id="fwL4" text="" textColor="#FFFFFF" textSize="9sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <text id="fwL5" text="" textColor="#FFFFFF" textSize="9sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>
                    <text id="fwStat" text="已抢:0 | 待机" textColor="#FFD700" textSize="8.5sp" maxLines="1" ellipsize="end" includeFontPadding="false"/>
                    <horizontal gravity="center_vertical" marginTop="3dp">
                        <text id="fwPauseBtn" text="暂停" bg="#E68A00" textColor="#FFFFFF" textSize="9.5sp" textStyle="bold" gravity="center" padding="0 3dp" w="0dp" layout_weight="1" marginRight="3dp"/>
                        <text id="fwStopBtn" text="结束" bg="#D93025" textColor="#FFFFFF" textSize="9.5sp" textStyle="bold" gravity="center" padding="0 3dp" w="0dp" layout_weight="1" marginLeft="3dp"/>
                    </horizontal>
                </vertical>
            </frame>
        );
        floatWindow.setPosition(Math.floor(W * 0.58), Math.floor(H * 0.20));
        floatWindow.setTouchable(true);

        floatWindow.fwPauseBtn.on("click", function () {
            isPaused = !isPaused;
            try {
                floatWindow.fwPauseBtn.setText(isPaused ? "继续" : "暂停");
                if (floatWindow.fwStat) floatWindow.fwStat.setText(isPaused ? "已暂停(点继续)" : "已恢复运行");
            } catch (e) { }
            toast(isPaused ? "已暂停，可自由操作手机" : "已继续运行");
        });

        floatWindow.fwStopBtn.on("click", function () {
            toast("正在结束脚本...");
            try { isPaused = false; } catch (e) { }
            threads.start(function () {
                stopAll();
            });
        });
    } catch (e) {
        log("悬浮窗创建失败（不影响运行）: " + e);
        floatWindow = null;
    }
}

// ==================== 14. 主循环 ====================

// 开局巡查一遍：把 1~N 间都看一遍，记录每间的福袋时间与奖品，之后交给调度器
function discoveryPhaseC(maxN) {
    log("先巡查一遍，记录各房间的福袋时间与奖品（最多 " + maxN + " 间）");
    for (let i = 0; i < maxN; i++) {
        waitIfPaused();
        let here = readTitle();
        if (!here) {
            if (isLiveList()) {
                if (!enterFirstRoomFromList()) return;
                pauseSleep(1400);
                continue;
            }
            pauseSleep(600);
            continue;
        }
        syncOrder(here, 1);
        let room = getOrCreateRoom(here, curPos);
        if (room.prizeOK === null) {
            let bag = waitBagInRoom(room);
            if (bag) {
                lastFoundBagGlobalAt = Date.now();
                if (bag.remainSec >= 1) syncBag(room, Date.now() + bag.remainSec * 1000);
                if (bag.state === "joined") syncJoinedFromPill(room);
                judgeRoomPrize(room, bag);
            } else {
                room.lastCheckedAt = Date.now();
                room.bagState = "UNKNOWN";
                log("[" + shortName(room.name) + "] 暂时没看到福袋，等会儿回来补抓");
            }
        }
        updateFloaty("巡查 " + shortName(room.name));
        if (order.length >= maxN) break;
        if (hasImminentDraw(null, 90)) {
            log("已有房间快开奖了，提前结束巡查，交给调度");
            break;
        }
        if (dir > 0 && curPos >= maxN - 1) break;
        let after = slideOne(1);
        if (!after || sameShop(after, here)) {
            log("到关注流边界了，结束巡查");
            dir = -1;
            break;
        }
        syncOrder(after, 1);
    }
}

function mainLoop() {
    // 按模式分派：B/A 走列表引擎，C 走原来的关注流引擎（内核完全共用）
    let mode = storage.get("patrolMode", "sequential");
    if (mode === "fixed") { runListEngine(false); return; }
    if (mode === "dynamic") { runListEngine(true); return; }

    let maxN = parseInt(storage.get("patrolMaxN", 6), 10) || 6;
    maxN = Math.max(1, Math.min(6, maxN));
    let idleMin = parseInt(storage.get("maxIdleMin", 20), 10) || 20;
    let idleMs = idleMin * 60 * 1000;

    log("=== 开始巡查：最多 " + maxN + " 个房间，报名窗口 " +
        storage.get("joinMinSec", 40) + "~" + storage.get("joinMaxSec", 55) + "s ===");

    lastFoundBagGlobalAt = Date.now();

    if (isLiveList()) {
        log("当前在「正在直播」列表，进入第 1 个直播间");
        enterFirstRoomFromList();
        pauseSleep(1500);
    }

    let t0 = readTitle();
    if (t0) {
        syncOrder(t0, 1);
        getOrCreateRoom(t0, curPos);
        log("起始房间: " + t0);
    }

    // 关键：先巡查一遍，否则“总是去最近开奖房间”的策略会一开局就停在第 1 间不动
    if (order.length < maxN) {
        discoveryPhaseC(maxN);
    }

    compactOrder();

    let stopCnt = 0;
    let guard = 0;
    let titleFail = 0;
    let lastPauseLogAt = 0;

    while (true) {
        waitIfPaused();
        guard++;
        if (guard > 200000) { log("循环次数过多，安全停止"); break; }

        // 0) 必须停在抖音前台，否则会把 AutoJs 或别的 App 的文字当成房间名
        if (!isDouyinForeground()) {
            if (Date.now() - lastPauseLogAt > 5000) {
                lastPauseLogAt = Date.now();
                log("当前不在抖音前台，暂停读屏，等待切回…");
            }
            pauseSleep(800);
            continue;
        }

        // 0.5) 房间列表去重（防止同一间房被写成两条，越滑越乱）
        dedupeOrder();

        // 0.6) 超时守护
        if (Date.now() - lastFoundBagGlobalAt > idleMs) {
            log("连续 " + idleMin + " 分钟没有目标福袋，结束运行");
            if (storage.get("autoHome", false)) { try { home(); } catch (e) { } }
            break;
        }

        // 1) 当前房间
        let here = readTitle();
        if (!here) {
            titleFail++;
            if (isLiveList()) {
                log("回到直播列表，重新进入");
                enterFirstRoomFromList();
                titleFail = 0;
                pauseSleep(1500);
                continue;
            }
            if (isLoadingScreen()) { pauseSleep(1500); continue; }
            if (titleFail < 4) { pauseSleep(500); continue; }
            titleFail = 0;
            // 先排除“弹窗挡住/动画没结束”，绝不在直播间里误点右上角那个 X
            if (popupStillOpen()) {
                log("读不到店名但检测到弹窗，先关弹窗");
                closePopupSmart(false);
                pauseSleep(500);
                continue;
            }
            if (!isLiveList()) {
                log("标题暂时读不到，但还在直播间里，稍等重读（不点 X）");
                pauseSleep(1500);
                continue;
            }
            log("确认在直播列表页，重新进入");
            enterFirstRoomFromList();
            pauseSleep(1200);
            continue;
        }
        titleFail = 0;
        if (curName && !sameShop(here, curName) && curPos >= 0) {
            syncOrder(here, dir);
        } else if (!curName) {
            syncOrder(here, dir);
        } else {
            curName = here;
        }
        let room = getOrCreateRoom(here, curPos);

        // 2) 开奖结果
        let rr = handleResult(room, false);
        if (rr !== "NONE") {
            log("[" + room.name + "] 结果: " + rr + "，继续巡查");
            resetRoomBag(room);
            postDrawRefresh(room);
            continue;
        }

        // 3) 读左上角福袋（别的房间马上要开奖时只做短探测，绝不在这里耗 12 秒）
        let urgentOther = hasImminentDraw(room, 70);
        let bag = waitBagInRoom(room, urgentOther ? 1500 : 0);
        if (bag) {
            lastFoundBagGlobalAt = Date.now();
            let endAt = Date.now() + bag.remainSec * 1000;
            let isNew;
            if (bag.remainSec >= 1) isNew = syncBag(room, endAt);
            else {
                isNew = false;
                if (room.bagState !== "SEEN") { room.bagState = "SEEN"; room.lastSeenAt = Date.now(); }
            }
            if (bag.state === "joined") syncJoinedFromPill(room);
            // 左上角显示「待参与」但脚本以为已报名 → 以画面为准，准备补报
            if (bag.state === "pending" && room.isJoined && (Date.now() - room.joinedAt > 25000)) {
                log("胶囊显示「待参与」，重置报名状态准备补报");
                room.isJoined = false;
            }

            if (isNew) log("[" + room.name + "] 发现福袋 " + fmtSec(bag.remainSec) + " (" + bag.src + ")");
            // 没判过奖品，或“只有待参与/已参与、没有剩余时间”→ 开弹窗读一次
            if (room.prizeOK === null || room.endAt <= Date.now() + 5000) {
                if (judgeRoomPrize(room, bag)) {
                    if (room.endAt > 0) log("[" + room.name + "] 时间已确认 " + fmtSec((room.endAt - Date.now()) / 1000));
                }
            }
        } else {
            room.lastCheckedAt = Date.now();
            if (!urgentOther) {
                // 胶囊已过开奖时间且看不到图标 → 本袋彻底结束，清状态（已报名的交给锁房流程）
                if (room.endAt > 0 && Date.now() > room.endAt + 4000 && !room.isJoined) resetRoomBag(room);
                if (!room.isJoined) {
                    if (room.drewAt && Date.now() - room.drewAt < 15 * 60000) {
                        // 刚开过奖：挂「待回访新福袋」，45 秒后调度器会优先回来补抓
                        markNeedRevisit(room, "刚开过奖");
                    } else if (room.visitCount >= 2) {
                        room.bagState = "NONE";
                        room.noneUntil = Date.now() + 90000;
                    } else {
                        room.bagState = "UNKNOWN";
                    }
                }
            }
            updateFloaty("无福袋:" + shortName(room.name));
        }

        // 4) 已报名 → 锁房等开奖
        if (room.isJoined && room.endAt > 0) {
            let rem = (room.endAt - Date.now()) / 1000;
            if (rem > -15) {
                lockUntilDraw(room);
                postDrawRefresh(room);
                continue;
            }
        }

        // 5) 进入报名窗口 → 报名
        if (room.prizeOK === true && room.endAt > 0 && !room.isJoined && (room.flowCount || 0) < 2) {
            let rem = (room.endAt - Date.now()) / 1000;
            if (rem > 0 && rem <= joinWindowOf(room) + 3) {
                let okj = joinFlow(room, bag);
                if (okj) { lockUntilDraw(room); postDrawRefresh(room); continue; }
                log("[" + room.name + "] 本次报名未成功，先离开以免耽误其它房");
            }
        }

        // 6) 决策下一站
        let dec = chooseNext(room);

        if (dec.action === "GO") {
            log("前往 " + shortName(dec.room.name) + " 剩 " + fmtSec(dec.rem) +
                (dec.rem <= 150 ? "（进留房窗口）" : "（先过去等）"));
            if (!travelTo(dec.room.name)) log("前往失败: " + shortName(dec.room.name));
            continue;
        }

        if (dec.action === "RESCAN") {
            log("补抓新福袋 " + shortName(dec.room.name));
            if (!travelTo(dec.room.name)) log("补抓前往失败");
            continue;
        }

        if (dec.action === "STAY") {
            let rem = dec.rem;
            // 时间够就先去“补看”：优先没读过的，其次最久没看的（含被判成“没有福袋”的）
            if (rem > 150 && storage.get("rescanUnknown", true)) {
                let u = pickRescanRoom(dec.room);
                if (!u) u = pickStalestRoom(dec.room, rem);
                if (u) {
                    log("最近目标是 " + shortName(dec.room.name) + "(" + fmtSec(rem) + ")，先去补看 " + shortName(u.name) + " 的福袋");
                    // 专门跑一趟，就把等待时间给足（不要按“刚看过”的 3.5 秒敷衍）
                    if (u.bagState === "NONE") u.bagState = "UNKNOWN";
                    if (travelTo(u.name)) continue;
                }
            }
            humanLike();
            updateFloaty("等窗口 " + shortName(dec.room.name) + " " + fmtSec(rem));
            pauseSleep(random(1200, 2000));
            continue;
        }

        // 7) IDLE：当前没有任何已知目标
        //    房间还没凑够、滑动还有效 → 继续滑着发现；否则原地等 / 补抓
        if (order.length >= maxN || stopCnt >= 4) {
            let u = pickRescanRoom(room);
            if (u && storage.get("rescanUnknown", true)) {
                log("没有已知目标，补抓 " + shortName(u.name));
                if (travelTo(u.name)) continue;
            }
            humanLike();
            updateFloaty("等待新福袋");
            pauseSleep(random(1500, 2500));
            continue;
        }
        // 到边界先掉头，别滑出你设定的房间范围
        if (dir > 0 && curPos >= maxN - 1) dir = -1;
        else if (dir < 0 && curPos <= 0) dir = 1;

        let before = here;
        let after = slideOne(dir);
        if (!after || sameShop(after, before)) {
            stopCnt++;
            if (stopCnt >= 2) {
                dir = -dir;
                stopCnt = 0;
                log("已到边界，反向巡查");
            }
        } else {
            stopCnt = 0;
            syncOrder(after, dir);
            getOrCreateRoom(after, curPos);
        }
        pauseSleep(250);
    }

    log("=== 巡查结束 ===");
    updateFloaty("已停止");
}

// ==================== 14.5 模式 B / 模式 A 引擎（共用同一套内核） ====================
// B/A 与 C 的差别只有“怎么到某个房间”，读福袋/判奖品/报名/锁房/开奖处理全部复用上面的函数。

let badRoomUntil = {};

function isBadRoom(key) {
    if (!key) return false;
    let t = badRoomUntil[key];
    if (!t) return false;
    if (t > Date.now()) return true;
    delete badRoomUntil[key];
    return false;
}

function markBadRoom(room, minutes) {
    if (!room) return;
    let min = minutes || parseInt(storage.get("badPrizeSkipMin", 20), 10) || 20;
    badRoomUntil[room.key] = Date.now() + min * 60000;
    log("[" + room.name + "] 记入免进名单 " + min + " 分钟");
}

// 匹配打分：完全同名 1000 / 同店 500 / 匹配词 100+命中段数；户外与官方冲突直接判 0
// 用打分而不是“第一个命中”，避免「汉鼎官方」和「汉鼎户外」被 OCR 丢字时认错房间
function matchScore(text, room) {
    if (!text || !room) return 0;
    let ct = cleanName(text);
    let cr = cleanName(room.name);
    if (!ct || !cr) return 0;
    let outT = ct.indexOf("户外") !== -1;
    let outR = cr.indexOf("户外") !== -1;
    if (outT !== outR) return 0;

    let score = 0;
    if (ct === cr) score = 1000;
    else if (sameShop(ct, cr)) score = 500;

    let mk = String(room.matchKey || "").trim();
    if (mk) {
        let parts = mk.split("*");
        let pos = 0, hit = 0, ok = true;
        for (let i = 0; i < parts.length; i++) {
            let p = parts[i].trim();
            if (!p) continue;
            let idx = text.indexOf(p, pos);
            if (idx === -1) { ok = false; break; }
            pos = idx + p.length;
            hit++;
        }
        if (ok && hit > 0 && (100 + hit) > score) score = 100 + hit;
    }
    return score;
}

function matchesConfigured(text, room) {
    return matchScore(text, room) > 0;
}

function findConfiguredRoom(text) {
    let best = null, bestScore = 0;
    for (let i = 0; i < rooms.length; i++) {
        let sc = matchScore(text, rooms[i]);
        if (sc > bestScore) { bestScore = sc; best = rooms[i]; }
    }
    return best;
}

function initRoomsForListMode(isDynamic) {
    rooms = [];
    order = [];
    curPos = -1;
    curName = "";
    if (isDynamic) {
        log("模式A：从直播列表自动搜寻，最多 " + (parseInt(storage.get("dynamicMaxN", 6), 10) || 6) + " 间");
        return;
    }
    for (let i = 0; i < 6; i++) {
        let cfg = getFixedRoomCfg(i);
        if (cfg && cfg.enabled) {
            let r = newRoom(cfg.name, -1);
            r.matchKey = sanitizeMatchKey(cfg.name, cfg.matchKey);
            rooms.push(r);
        }
    }
    if (rooms.length === 0) {
        let c0 = getFixedRoomCfg(0);
        let r0 = newRoom(c0.name, -1);
        r0.matchKey = sanitizeMatchKey(c0.name, c0.matchKey);
        rooms.push(r0);
    }
    let names = [];
    for (let i = 0; i < rooms.length; i++) names.push(shortName(rooms[i].name));
    log("模式B：指定 " + rooms.length + " 间 → " + names.join("、"));
}

function enterFromListByRoom(room) {
    if (!room) return false;
    if (!ensureLiveList()) return false;
    scrollListToTop();
    let rewound = false;
    let brand = cleanName(room.name).slice(0, 2);
    for (let page = 0; page < 8; page++) {
        waitIfPaused();
        let nodes = null;
        try { nodes = textContains(brand).find(); } catch (e) { }
        if (nodes && nodes.length) {
            for (let i = 0; i < nodes.length; i++) {
                let t = "";
                try { t = (nodes[i].text() || "") + " " + (nodes[i].desc() || ""); } catch (e) { continue; }
                if (!matchesConfigured(t, room)) continue;
                let b;
                try { b = nodes[i].bounds(); } catch (e) { continue; }
                let cx = (b.centerX() < W * 0.5) ? Math.floor(W * 0.25) : Math.floor(W * 0.75);
                let cy = Math.max(Math.floor(H * 0.18), b.centerY() - 50);
                safeClick(cx, cy, 8, true);
                pauseSleep(1300);
                if (!isLiveList()) { log("列表节点命中: " + shortName(room.name)); return true; }
            }
        }
        let cards = scanListCards();
        for (let i = 0; i < cards.length; i++) {
            if (!matchesConfigured(cards[i].text, room)) continue;
            safeClick(cards[i].cx, cards[i].cy, 8, true);
            pauseSleep(1300);
            if (!isLiveList()) { log("列表OCR命中: " + shortName(room.name)); return true; }
        }
        if (atListBottom()) {
            if (!rewound) { rewound = true; scrollListToTop(); continue; }
            break;
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        pauseSleep(950);
    }
    log("列表里没找到: " + room.name);
    return false;
}

function travelBySwipeSearch(room) {
    let maxN = parseInt(storage.get("maxSwipeCount", 8), 10) || 8;
    let cur = readTitle();
    if (cur && matchesConfigured(cur, room)) return true;
    let moved = 0;
    for (let i = 0; i < maxN; i++) {
        waitIfPaused();
        let name = slideOne(1);
        if (isLiveList()) return false;
        if (!name) continue;
        if (matchesConfigured(name, room)) { log("下滑命中: " + shortName(name)); return true; }
        moved++;
    }
    for (let i = 0; i < moved + maxN; i++) {
        waitIfPaused();
        let name = slideOne(-1);
        if (isLiveList()) return false;
        if (name && matchesConfigured(name, room)) { log("上滑命中: " + shortName(name)); return true; }
    }
    return false;
}

function switchToRoom(room) {
    if (!room) return false;
    let method = storage.get("switchMethod", "list");
    if (method === "swipe") {
        if (travelBySwipeSearch(room)) return true;
        log("滑动没找到 " + shortName(room.name) + " → 改从列表进");
    }
    if (enterFromListByRoom(room)) return true;
    room.failEnterCount = (room.failEnterCount || 0) + 1;
    log("进入失败 [" + room.name + "] 第 " + room.failEnterCount + " 次");
    if (room.failEnterCount >= 3) {
        room.failEnterCount = 0;
        markBadRoom(room);
        log("[" + room.name + "] 连续进不去，先放进免进名单");
    }
    return false;
}

function looksLikeShop(t) {
    if (!t || t.length < 2) return false;
    let kws = ["旗舰", "专卖", "专营", "官方", "户外", "渔具", "钓具", "店", "渔", "钓"];
    for (let i = 0; i < kws.length; i++) if (t.indexOf(kws[i]) !== -1) return true;
    return false;
}

function discoverNewRoom() {
    let maxN = parseInt(storage.get("dynamicMaxN", 6), 10) || 6;
    if (rooms.length >= maxN) return "";
    if (!ensureLiveList()) return "";
    scrollListToTop();
    let rewound = false;
    for (let page = 0; page < 8; page++) {
        waitIfPaused();
        let cards = scanListCards();
        for (let i = 0; i < cards.length; i++) {
            let txt = cards[i].text;
            if (!txt || txt.length < 2) continue;
            if (!looksLikeShop(txt)) continue;
            if (findConfiguredRoom(txt)) continue;
            let key = roomKey(cleanName(txt));
            if (isBadRoom(key)) continue;
            log("探查新直播间: " + cleanName(txt).slice(0, 12));
            safeClick(cards[i].cx, cards[i].cy, 8, true);
            pauseSleep(1400);
            if (isLiveList()) continue;
            return readTitle();
        }
        if (atListBottom()) {
            if (!rewound) { rewound = true; scrollListToTop(); continue; }
            break;
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        pauseSleep(950);
    }
    return "";
}

function pickRoomToRevisit(cur) {
    let now = Date.now();
    let best = null, bestScore = -1e9;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (cur && r.key === cur.key) continue;
        if (r.isJoined) continue;
        if (r.endAt > now + 8000 && r.prizeOK === true) continue;
        if (isBadRoom(r.key)) continue;
        if (r.bagState === "NONE" && r.noneUntil > now) continue;
        if (r.bagState === "REVISIT" && r.noneUntil > now) continue;
        let stale = now - (r.lastCheckedAt || 0);
        let score = stale / 1000;
        if (r.bagState === "UNKNOWN" || r.bagState === "REVISIT") score += 1000;
        if (score > bestScore) { bestScore = score; best = r; }
    }
    return best;
}

function runListEngine(isDynamic) {
    let maxN = isDynamic ? (parseInt(storage.get("dynamicMaxN", 6), 10) || 6)
        : (parseInt(storage.get("patrolMaxN", 6), 10) || 6);
    maxN = Math.max(1, Math.min(6, maxN));
    let idleMin = parseInt(storage.get("maxIdleMin", 20), 10) || 20;
    let idleMs = idleMin * 60 * 1000;

    initRoomsForListMode(isDynamic);
    log("=== 开始巡查（" + (isDynamic ? "模式A 列表自动搜寻" : "模式B 指定名单") + "），目标 " + maxN + " 间 ===");
    lastFoundBagGlobalAt = Date.now();

    if (isLiveList()) {
        if (!enterFirstRoomFromList()) log("进入直播间失败");
        pauseSleep(1500);
    }

    let guard = 0;
    let titleFail = 0;
    while (true) {
        waitIfPaused();
        guard++;
        if (guard > 200000) { log("循环过多，安全停止"); break; }

        // 0) 超时守护
        if (Date.now() - lastFoundBagGlobalAt > idleMs) {
            log("连续 " + idleMin + " 分钟没有目标福袋，结束运行");
            if (storage.get("autoHome", false)) { try { home(); } catch (e) { } }
            break;
        }

        // 1) 当前在哪
        let here = readTitle();
        if (!here) {
            if (isLiveList()) {
                titleFail = 0;
                if (isDynamic && rooms.length < maxN) {
                    if (discoverNewRoom()) { pauseSleep(1200); continue; }
                }
                let pk = pickRoomToRevisit(null);
                if (pk && enterFromListByRoom(pk)) { pauseSleep(1100); continue; }
                if (rooms.length > 0 && enterFromListByRoom(rooms[0])) { pauseSleep(1100); continue; }
                pauseSleep(1400);
                continue;
            }
            if (isLoadingScreen()) { pauseSleep(1200); continue; }
            titleFail++;
            if (titleFail < 5) { pauseSleep(600); continue; }
            titleFail = 0;
            log("连续读不到店名，强制回列表");
            if (ensureLiveList()) {
                if (rooms.length > 0 && enterFromListByRoom(rooms[0])) { pauseSleep(900); continue; }
                enterFirstRoomFromList();
            }
            pauseSleep(1200);
            continue;
        }
        titleFail = 0;

        let room = findConfiguredRoom(here);
        let bag = null;
        let probed = false;

        if (room) {
            // 2) 开奖结果
            let rr = handleResult(room, false);
            if (rr !== "NONE") {
                log("[" + room.name + "] 结果: " + rr + "，继续巡查");
                resetRoomBag(room);
                postDrawRefresh(room);
                continue;
            }
        } else if (isDynamic && rooms.length < maxN) {
            // 3A) 不在名单里且还有名额 → 探查这个房间
            let cand = newRoom(here, -1);
            cand.matchKey = "";
            if (isBadRoom(cand.key)) {
                log("[" + cand.name + "] 在免进名单，换一间");
                if (!discoverNewRoom()) pauseSleep(1200);
                continue;
            }
            bag = waitBagInRoom(cand);
            if (!bag) {
                // 没福袋 ≠ 非目标房，只冷处理 5 分钟，别把好房间关 20 分钟
                markBadRoom(cand, 5);
                if (!discoverNewRoom()) pauseSleep(1200);
                continue;
            }
            lastFoundBagGlobalAt = Date.now();
            if (bag.remainSec >= 1) syncBag(cand, Date.now() + bag.remainSec * 1000);
            if (bag.state === "joined") syncJoinedFromPill(cand);
            if (!judgeRoomPrize(cand, bag)) {
                markBadRoom(cand);
                if (!discoverNewRoom()) pauseSleep(1200);
                continue;
            }
            rooms.push(cand);
            room = cand;
            probed = true;
            log("🎯 纳入第 " + rooms.length + " 间: " + cand.name);
        } else {
            // 3B) 名单外的房间 / 名额已满 → 换目标
            let pk = pickRoomToRevisit(null);
            if (pk && switchToRoom(pk)) { pauseSleep(1000); continue; }
            let c0 = pickRoomToRevisit(room);
            if (c0 && switchToRoom(c0)) { pauseSleep(1000); continue; }
            if (discoverNewRoom()) { pauseSleep(1000); continue; }
            // 兜底：别卡在一个不认识的房间
            if (rooms.length > 0 && enterFromListByRoom(rooms[0])) { pauseSleep(900); continue; }
            if (enterFirstRoomFromList()) { pauseSleep(1000); continue; }
            pauseSleep(1500);
            continue;
        }

        // 4) 读福袋（刚探查过的跳过）
        if (!probed) bag = waitBagInRoom(room);

        if (bag) {
            lastFoundBagGlobalAt = Date.now();
            let isNew = false;
            if (bag.remainSec >= 1) isNew = syncBag(room, Date.now() + bag.remainSec * 1000);
            else if (room.bagState !== "SEEN") { room.bagState = "SEEN"; room.lastSeenAt = Date.now(); }
            if (bag.state === "joined") syncJoinedFromPill(room);
            if (room.prizeOK === null) judgeRoomPrize(room, bag);
            if (isNew) log("[" + room.name + "] 发现福袋 " + fmtSec(bag.remainSec) + " (" + bag.src + ")");
        } else {
            room.lastCheckedAt = Date.now();
            if (room.endAt > 0 && Date.now() > room.endAt + 4000 && !room.isJoined) resetRoomBag(room);
            if (!room.isJoined) {
                if (room.drewAt && Date.now() - room.drewAt < 15 * 60000) {
                    // 刚开过奖：挂「待回访新福袋」，45 秒后调度器会优先回来补抓
                    markNeedRevisit(room, "刚开过奖");
                } else if (room.visitCount >= 2) {
                    room.bagState = "NONE";
                    room.noneUntil = Date.now() + 180000;
                } else {
                    room.bagState = "UNKNOWN";
                }
            }
            updateFloaty("无福袋:" + shortName(room.name));
        }

        // 5) 已报名 → 锁房等开奖
        if (room.isJoined && room.endAt > 0) {
            let rem = (room.endAt - Date.now()) / 1000;
            if (rem > -15) { lockUntilDraw(room); postDrawRefresh(room); continue; }
        }

        // 6) 报名窗口
        if (room.prizeOK === true && room.endAt > 0 && !room.isJoined && (room.flowCount || 0) < 2) {
            let rem = (room.endAt - Date.now()) / 1000;
            if (rem > 0 && rem <= joinWindowOf(room) + 3) {
                if (joinFlow(room, bag)) { lockUntilDraw(room); postDrawRefresh(room); continue; }
                log("[" + room.name + "] 本次报名未成功");
            }
        }

        // 7) 调度
        let dec = chooseNext(room);
        if (dec.action === "GO") {
            log("前往 " + shortName(dec.room.name) + " 剩 " + fmtSec(dec.rem));
            if (!switchToRoom(dec.room)) pauseSleep(1500); else pauseSleep(900);
            continue;
        }
        if (dec.action === "RESCAN") {
            log("补抓新福袋 " + shortName(dec.room.name));
            if (!switchToRoom(dec.room)) pauseSleep(1200); else pauseSleep(900);
            continue;
        }
        if (dec.action === "STAY") {
            let rem = dec.rem;
            if (rem > 150) {
                // 时间够：先去补抓“未知”房间的新福袋
                let rev0 = pickRoomToRevisit(room);
                if (rev0 && switchToRoom(rev0)) { pauseSleep(900); continue; }
                if (isDynamic && rooms.length < maxN) {
                    if (discoverNewRoom()) { pauseSleep(1000); continue; }
                }
            }
            humanLike();
            updateFloaty("等窗口 " + shortName(dec.room.name) + " " + fmtSec(rem));
            pauseSleep(random(1000, 1600));
            continue;
        }
        // IDLE：没有已知目标
        if (isDynamic && rooms.length < maxN) {
            if (discoverNewRoom()) { pauseSleep(1000); continue; }
        }
        let rev = pickRoomToRevisit(room);
        if (rev && switchToRoom(rev)) { pauseSleep(900); continue; }
        humanLike();
        pauseSleep(random(1400, 2200));
    }

    log("=== 巡查结束 ===");
    updateFloaty("已停止");
}

// ==================== 15. 启动与收尾 ====================

function cleanupAll() {
    isRunning = false;
    isPaused = false;
    stopFloatyTicker();
    try { if (floatWindow) { floatWindow.close(); } } catch (e) { }
    floatWindow = null;
    dropFrame();
    try { device.cancelKeepingAwake(); } catch (e) { }
}

function stopAll() {
    try {
        if (workThread && workThread.isAlive()) workThread.interrupt();
    } catch (e) { }
    workThread = null;
    cleanupAll();
    log("脚本已停止");
}

// ---------- 无障碍状态检测（auto.service 最可靠，拿不到时用一次轻量查询探针） ----------
function hasA11y() {
    try {
        if (typeof auto === "undefined") return false;
        if (auto.service) return true;
    } catch (e) { }
    try {
        // 没有无障碍时这里会抛异常，是最可靠的兜底探针
        textContains("__a11y_probe__").findOne(1);
        return true;
    } catch (e) {
        return false;
    }
}

/**
 * 【必须只在工作线程调用】
 * UI 线程上调用 auto.waitFor() 会把界面卡死，"去开启无障碍"的引导弹不出来，
 * 它就会超时返回 false —— 这正是"提示未开启无障碍"的根因（v17 放在 threads.start 里所以正常）。
 */
function ensureAccessibility() {
    if (hasA11y()) {
        log("无障碍服务已开启");
        return true;
    }
    log("无障碍未开启，调用 auto.waitFor() 引导开启…");
    try { auto.waitFor(); } catch (e) { log("auto.waitFor 异常: " + e); }
    for (let i = 0; i < 40; i++) {
        if (hasA11y()) {
            log("无障碍服务已就绪");
            return true;
        }
        sleep(500);
    }
    return hasA11y();
}

function saveUIConfigs() {
    storage.put("patrolMaxN", Math.max(1, Math.min(6, parseInt(ui.patrolMaxN.text(), 10) || 6)));
    storage.put("enterWaitSec", Math.max(5, Math.min(30, parseInt(ui.enterWaitSec.text(), 10) || 12)));
    storage.put("newBagWaitSec", Math.max(5, Math.min(40, parseInt(ui.newBagWaitSec.text(), 10) || 15)));
    storage.put("maxIdleMin", Math.max(5, Math.min(180, parseInt(ui.maxIdleMin.text(), 10) || 20)));

    let a = parseInt(ui.joinMinSec.text(), 10) || 40;
    let b = parseInt(ui.joinMaxSec.text(), 10) || 55;
    if (a > b) { let t = a; a = b; b = t; }
    storage.put("joinMinSec", Math.max(10, Math.min(120, a)));
    storage.put("joinMaxSec", Math.max(12, Math.min(120, b)));

    storage.put("rescanUnknown", ui.rescanToggle.isChecked());
    storage.put("onlyTargetPrize", ui.onlyTargetToggle.isChecked());
    storage.put("prizeWhiteWords", ui.prizeWhiteWords.text().trim());
    storage.put("prizeBlackWords", ui.prizeBlackWords.text().trim());
    storage.put("unknownAsTarget", ui.unknownAsTargetToggle.isChecked());
    storage.put("weakRodAsTarget", ui.weakRodToggle.isChecked());
    storage.put("fanClubMode", ui.fcAuto.isChecked() ? "auto" : "off");
    storage.put("randomLike", ui.randomLikeToggle.isChecked());
    storage.put("autoHome", ui.autoHomeToggle.isChecked());
    let pMode = "sequential";
    if (ui.modeB.isChecked()) pMode = "fixed";
    else if (ui.modeA.isChecked()) pMode = "dynamic";
    storage.put("patrolMode", pMode);
    storage.put("dynamicMaxN", Math.max(1, Math.min(6, parseInt(ui.dynamicMaxN.text(), 10) || 6)));
    storage.put("badPrizeSkipMin", Math.max(5, Math.min(180, parseInt(ui.badPrizeSkipMin.text(), 10) || 20)));
    storage.put("switchMethod", ui.methodSwipe.isChecked() ? "swipe" : "list");
    storage.put("maxSwipeCount", Math.max(2, Math.min(20, parseInt(ui.maxSwipeCount.text(), 10) || 8)));

    let chkIds = [ui.chk0, ui.chk1, ui.chk2, ui.chk3, ui.chk4, ui.chk5];
    let nameIds = [ui.name0, ui.name1, ui.name2, ui.name3, ui.name4, ui.name5];
    let keyIds = [ui.key0, ui.key1, ui.key2, ui.key3, ui.key4, ui.key5];
    for (let i = 0; i < 6; i++) {
        let rName = nameIds[i].text().trim() || ("直播间" + (i + 1));
        let rKey = sanitizeMatchKey(rName, keyIds[i].text().trim());
        storage.put("fixed_room_" + i, {
            enabled: chkIds[i].isChecked(),
            name: rName,
            matchKey: rKey
        });
    }

    storage.put("colorIconDetect", true);
}

ui.restoreDefaultRoomsBtn.on("click", function () {
    let chkIds = [ui.chk0, ui.chk1, ui.chk2, ui.chk3, ui.chk4, ui.chk5];
    let nameIds = [ui.name0, ui.name1, ui.name2, ui.name3, ui.name4, ui.name5];
    let keyIds = [ui.key0, ui.key1, ui.key2, ui.key3, ui.key4, ui.key5];
    for (let i = 0; i < 6; i++) {
        let def = DEFAULT_FIXED_ROOMS[i];
        storage.put("fixed_room_" + i, def);
        chkIds[i].setChecked(def.enabled);
        nameIds[i].setText(def.name);
        keyIds[i].setText(def.matchKey);
    }
    toast("已恢复默认名单");
});

ui.resetStatBtn.on("click", function () {
    storage.put("joinCount", 0);
    storage.put("winCount", 0);
    refreshStatUI();
    log("统计已清零");
    toast("统计已清零");
});

ui.openLogBtn.on("click", function () {
    if (logPath) {
        toast("日志: " + logPath);
        try { app.viewFile(logPath); } catch (e) { toast("日志路径: " + logPath); }
    } else {
        toast("本次尚未生成日志文件");
    }
});

ui.stopBtn.on("click", function () {
    stopAll();
    toast("已停止");
});

ui.startBtn.on("click", function () {
    saveUIConfigs();

    if (isRunning) { toast("脚本正在运行中"); return; }

    W = device.width;
    H = device.height;
    if (!W || !H) { toast("获取屏幕尺寸失败"); return; }

    initLogFile();
    log("屏幕: " + W + " x " + H);

    isPaused = false;
    isRunning = true;
    rooms = [];
    order = [];
    curPos = -1;
    curName = "";
    dir = 1;

    initFloaty();
    startFloatyTicker();
    refreshStatUI();
    toast("已启动，正在申请无障碍 / 截屏权限…");

    workThread = threads.start(function () {
        try {
            // 【关键】无障碍要和 v17 一样在工作线程里等，且不能只信 auto.waitFor() 的返回值
            if (!ensureAccessibility()) {
                log("无障碍服务未开启，脚本无法运行");
                toast("请先开启 AutoJs6 的无障碍服务");
                return;
            }
            if (!requestScreenCapture()) {
                log("截屏权限被拒绝");
                toast("截屏权限被拒绝");
                return;
            }
            device.keepScreenDim();
            if (!initOcr()) {
                log("OCR 引擎不可用，无法识别画面，请检查 AutoJs6 的 OCR 插件是否安装");
                toast("OCR 引擎不可用，已停止");
                return;
            }
            log("权限就绪，等待抖音到前台…");
            let waited = 0;
            while (!isDouyinForeground() && waited < 60000) {
                if (waited === 0) {
                    log("当前不在抖音，等你自己切过去（最多等 60 秒）");
                    toast("请切到抖音直播间");
                }
                sleep(500);
                waited += 500;
            }
            if (!isDouyinForeground()) log("等不到抖音前台，按当前画面开始（可能读不到店名）");
            log("开始巡查");
            toast("v1-all 开始运行");
            mainLoop();
        } catch (err) {
            log("运行异常: " + err);
            try { log("堆栈: " + (err.stack || "")); } catch (e) { }
        } finally {
            isRunning = false;
            stopFloatyTicker();
            try { if (floatWindow) floatWindow.close(); } catch (e) { }
            floatWindow = null;
            dropFrame();
            try { device.cancelKeepingAwake(); } catch (e) { }
        }
    });
});

events.on("exit", function () {
    stopFloatyTicker();
    try { if (workThread && workThread.isAlive()) workThread.interrupt(); } catch (e) { }
    try { if (floatWindow) floatWindow.close(); } catch (e) { }
    dropFrame();
    try { device.cancelKeepingAwake(); } catch (e) { }
});

refreshStatUI();
