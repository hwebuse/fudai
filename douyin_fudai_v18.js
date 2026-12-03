"ui";

/**
 * ============================================================================
 * 抖音福袋助手 v18.0 (C模式默认主力 + 开奖智能分流 + 店名绑定免验 + 100%回读报名)
 * ============================================================================
 *
 * v18.0 核心修复与升级：
 * 1. [彻底修复 v17 到 60 秒后不点开福袋、不报名的问题]
 *    - 到达报名窗口时，强制先实时扫描左上角获取福袋最新坐标(防止券图标增减导致福袋左右移位)，
 *      再带多点偏移重试打开弹窗，通过“无障碍节点 + OCR + 底部粉红按钮色带 + 几何兜底”四重定位点击“一键发表评论”，
 *      点击后必须回读确认“任务已完成/已参与”才计数！
 * 2. [完全实现你推演的“1房4m / 2房8m / 3房3m”最优时间片调度]
 *    - 某房开奖结束后，先检查其他目标房是否有剩余 <= 150s 的紧急房间：
 *      · 有急件(如1房只剩60s)：立即将刚开奖的3房标为“待强刷重扫”，0秒停留直奔1房！
 *      · 无急件：留在刚开奖房间执行1次“上下滑强刷重回本房”(破除新福袋不显示Bug)，等12~15s记录新袋时间；
 *    - 空档期回访“待强刷重扫”房间时，若5秒未见福袋自动原地强刷一次把卡住的新福袋刷出来！
 * 3. [目标礼品与店名绑定 (免重复开窗验货)]
 *    - 某店验证过一次是鱼竿(或模式B勾选的指定店)，自动绑定店名，后续新福袋直接读左上角时间，直到压哨才开窗报名！
 */

let storage = storages.create("fishing_rod_fudai_v180");

const DEFAULT_FIXED_ROOMS = [
    { enabled: true,  name: "汉鼎官方旗舰店", matchKey: "汉鼎*官方*" },
    { enabled: true,  name: "汉鼎户外旗舰店", matchKey: "汉鼎*户外*" },
    { enabled: true,  name: "领路人官方旗舰店", matchKey: "领路*" },
    { enabled: false, name: "沃鼎官方旗舰店", matchKey: "沃鼎*官方*" },
    { enabled: false, name: "富源百川官方旗舰店", matchKey: "富源*百川*" },
    { enabled: false, name: "美人鱼官方旗舰店", matchKey: "美人鱼*官方*" }
];

function sanitizeMatchKey(roomName, rawKey) {
    let nameStr = String(roomName || "").trim();
    let keyStr = String(rawKey || "").trim();
    if (!keyStr) return nameStr.slice(0, 2) + "*";
    if (nameStr.indexOf("领路") !== -1) return "领路*";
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

const C = {
    iconY1: 0.100,
    iconY2: 0.198,
    pillY: 0.138,
    pillH: 0.044,
    scanXMax: 0.560,
    slotA_L: 0.010, slotA_W: 0.285,
    slotB_L: 0.245, slotB_W: 0.315,
    iconOffsetY: 0.014,

    titleL: 0.130, titleT: 0.036, titleW: 0.340, titleH: 0.036,

    popupTop: 0.440,
    popupH: 0.540,
    joinBtnY: 0.905,

    listTop: 0.110,
    listH: 0.865,
    listCardTop: 0.160,
    closeBtnX: 0.943, closeBtnY: 0.067,

    swipeTop: 0.780,
    swipeBottom: 0.215,
    swipeMidX: 0.500,
    swipeJitterX: 0.030,

    resultTop: 0.180, resultH: 0.640
};

// ==================== 1. UI 可视化配置界面 ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音福袋助手 v18.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="2"/>
            <text text="C模式默认主力 · 开奖智能分流(有急件先切走/无急件强刷等新袋) · 店名绑定免验货" textSize="10.5sp" textColor="#0055AA" marginBottom="6"/>

            {/* 一、模式选择 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、巡查模式（默认推荐模式C）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="modeGroup" orientation="vertical">
                        <radio id="modeC" text="模式C(推荐)：关注流顺序上下滑 (前X个房间上下滑，最稳最快)" checked="{{storage.get('patrolMode','sequential') === 'sequential'}}" textSize="12sp"/>
                        <radio id="modeB" text="模式B：只在下方勾选的指定直播间之间切换" checked="{{storage.get('patrolMode','sequential') === 'fixed'}}" textSize="12sp"/>
                        <radio id="modeA" text="模式A：从直播列表自动搜寻 N 个目标直播间" checked="{{storage.get('patrolMode','sequential') === 'dynamic'}}" textSize="12sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical" bg="#E8F5E9" padding="6 4" marginTop="4">
                        <text text="巡查房间数 X：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="patrolMaxN" inputType="number" text="{{storage.get('patrolMaxN','3')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="个 (1~6) | 急件抢先阈值：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="urgentThresholdSec" inputType="number" text="{{storage.get('urgentThresholdSec','150')}}" w="45dp" textSize="13sp" gravity="center"/>
                        <text text="秒" textSize="12sp" textColor="#1B5E20"/>
                    </horizontal>

                    <horizontal gravity="center_vertical" marginTop="4">
                        <text text="【模式B】切换方式：" textSize="11sp" textColor="#555555"/>
                        <radio id="methodSwipe" text="直播内上下滑(快)" checked="{{storage.get('switchMethod','swipe') === 'swipe'}}" textSize="11sp"/>
                        <radio id="methodList" text="直播列表进(准)" checked="{{storage.get('switchMethod','swipe') === 'list'}}" textSize="11sp"/>
                    </horizontal>

                    <horizontal gravity="center_vertical" marginTop="4">
                        <text text="【模式B】指定直播间名单：" textSize="11sp" textColor="#666666" w="0dp" layout_weight="1"/>
                        <button id="restoreDefaultRoomsBtn" text="恢复默认" style="Widget.AppCompat.Button.Borderless" w="65dp" h="28dp" textSize="10sp"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk0" checked="{{getFixedRoomCfg(0).enabled}}" w="36dp"/>
                        <input id="name0" text="{{getFixedRoomCfg(0).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key0" text="{{getFixedRoomCfg(0).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk1" checked="{{getFixedRoomCfg(1).enabled}}" w="36dp"/>
                        <input id="name1" text="{{getFixedRoomCfg(1).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key1" text="{{getFixedRoomCfg(1).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk2" checked="{{getFixedRoomCfg(2).enabled}}" w="36dp"/>
                        <input id="name2" text="{{getFixedRoomCfg(2).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key2" text="{{getFixedRoomCfg(2).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk3" checked="{{getFixedRoomCfg(3).enabled}}" w="36dp"/>
                        <input id="name3" text="{{getFixedRoomCfg(3).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key3" text="{{getFixedRoomCfg(3).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk4" checked="{{getFixedRoomCfg(4).enabled}}" w="36dp"/>
                        <input id="name4" text="{{getFixedRoomCfg(4).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key4" text="{{getFixedRoomCfg(4).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk5" checked="{{getFixedRoomCfg(5).enabled}}" w="36dp"/>
                        <input id="name5" text="{{getFixedRoomCfg(5).name}}" w="0dp" layout_weight="1.15" textSize="11sp" singleLine="true"/>
                        <input id="key5" text="{{getFixedRoomCfg(5).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                </vertical>
            </card>

            {/* 二、压哨报名时间与强刷重扫参数 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、压哨报名窗口与强刷重扫设置" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal gravity="center_vertical" bg="#FFEBEE" padding="6 4">
                        <text text="压哨报名窗口：" textSize="12sp" textColor="#B71C1C" textStyle="bold"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec','48')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp" textColor="#B71C1C"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec','59')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="秒 (实时找袋秒点)" textSize="11sp" textColor="#B71C1C"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋：" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec','12')}}" w="44dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (等不到标为未知，空档重扫)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="开奖后等新袋：" textSize="12sp" w="95dp"/>
                        <input id="newBagWaitSec" inputType="number" text="{{storage.get('newBagWaitSec','14')}}" w="44dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (无急件时先强刷1次再等)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="非目标免进：" textSize="12sp" w="95dp"/>
                        <input id="badPrizeSkipMin" inputType="number" text="{{storage.get('badPrizeSkipMin','30')}}" w="44dp" textSize="12sp" gravity="center"/>
                        <text text="分钟 | 无福袋超时：" textSize="11sp" textColor="#666666"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin','20')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="分" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="bindShopPrizeToggle" text="目标礼品与店名绑定 (验过一次鱼竿后，该店新袋直接读左上角时间，不重复开窗!)" checked="{{storage.get('bindShopPrize', true)}}" textSize="12sp" textColor="#0055AA" textStyle="bold" marginTop="2"/>
                    <Switch id="rescanToggle" text="空档期自动回访并强刷“未知/待重扫”房间" checked="{{storage.get('rescanUnknown', true)}}" textSize="12sp"/>
                </vertical>
            </card>

            {/* 三、奖品过滤与互动 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、奖品过滤（只认鱼竿）与粉丝团" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="onlyTargetToggle" text="开启奖品过滤（非鱼竿不报名且见名秒滑过）" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp"/>
                    <horizontal gravity="center_vertical">
                        <text text="必含词" textSize="12sp" w="60dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords','钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除词" textSize="12sp" w="60dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords','竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <Switch id="unknownAsTargetToggle" text="读不出奖品（纯图片）时按“目标”处理" checked="{{storage.get('unknownAsTarget', true)}}" textSize="12sp"/>
                    <Switch id="weakRodToggle" text="剔除配件后含单个“竿/杆”字也算目标" checked="{{storage.get('weakRodAsTarget', true)}}" textSize="12sp"/>

                    <radiogroup id="fanClubGroup" orientation="horizontal" marginTop="2">
                        <radio id="fcOff" text="需加粉丝团：跳过(不花钱)" checked="{{storage.get('fanClubMode','off') === 'off'}}" textSize="11sp"/>
                        <radio id="fcAuto" text="需加粉丝团：自动加入(1抖币)" checked="{{storage.get('fanClubMode','off') === 'auto'}}" textSize="11sp"/>
                    </radiogroup>
                    <Switch id="randomLikeToggle" text="等待时偶尔拟人点赞（最后15秒静默防延迟）" checked="{{storage.get('randomLike', true)}}" textSize="12sp"/>
                    <Switch id="autoHomeToggle" text="超时无目标时退回桌面" checked="{{storage.get('autoHome', false)}}" textSize="12sp"/>
                </vertical>
            </card>

            {/* 四、数据看板 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text id="statText" text="累计参与：0 次 | 累计中奖：0 次" textSize="13sp" textColor="#0066CC"/>
                    <text id="logText" text="最近：等待启动..." textSize="10.5sp" textColor="#555555" marginTop="2"/>
                    <horizontal marginTop="2">
                        <button id="resetStatBtn" text="清零统计与店铺绑定" style="Widget.AppCompat.Button.Borderless" w="auto" h="32dp" textSize="11sp"/>
                        <button id="openLogBtn" text="查看日志文件" style="Widget.AppCompat.Button.Borderless" w="auto" h="32dp" textSize="11sp"/>
                    </horizontal>
                </vertical>
            </card>

            <horizontal marginTop="6">
                <button id="startBtn" text="保存并启动 v18.0" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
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

let rooms = [];
let order = [];
let curPos = -1;
let curName = "";
let dir = 1;

let goodShopMap = {};     // 已绑定的鱼竿目标店 key -> true
let badRoomUntil = {};    // 非目标礼品店 key -> 过期时间戳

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
        files.append(logPath, "\n===== " + new Date().toTimeString().slice(0, 8) + " 启动 v18.0 =====\n");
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
    log("✅ 报名成功 [" + room.name + "] " + why + "（累计 " + n + "）");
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

    pauseSleep(fast ? random(480, 740) : random(850, 1300));
}

function swipeOne(dirn) {
    let sx = Math.floor(W * C.swipeMidX) + random(-Math.floor(W * C.swipeJitterX), Math.floor(W * C.swipeJitterX));
    let ex = sx + random(-18, 18);
    let y1, y2;
    if (dirn > 0) { y1 = Math.floor(H * C.swipeTop); y2 = Math.floor(H * C.swipeBottom); }
    else { y1 = Math.floor(H * C.swipeBottom); y2 = Math.floor(H * C.swipeTop); }
    try { swipe(sx, y1, ex, y2, random(320, 430)); } catch (e) { }
}

// ==================== 5. 取帧与 OCR（帧复用 + 显式回收） ====================

let _frame = null;
let _frameAt = 0;

function getFrame(maxAge) {
    let age = maxAge || 600;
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

function initOcr() {
    try {
        if (typeof ocr !== "undefined") {
            try { ocr.mode = "mlkit"; } catch (e) { }
            if (ocr.mlkit && typeof ocr.mlkit.detect === "function") {
                ocrEngine = ocr.mlkit;
                log("OCR 引擎: ML Kit");
                return true;
            }
            if (typeof ocr.detect === "function") {
                ocrEngine = ocr;
                log("OCR 引擎: 全局 ocr");
                return true;
            }
        }
        if (typeof $ocr !== "undefined" && typeof $ocr.create === "function") {
            ocrEngine = $ocr.create({ models: "default" });
            log("OCR 引擎: $ocr.create");
            return true;
        }
    } catch (e) {
        log("OCR 初始化异常: " + e);
    }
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
            let txt = (typeof it === "string") ? it : (it.text || it.label || "");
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

// ==================== 6. 文本工具与防“福”字粘连解析 ====================

function fmtSec(sec) {
    let s = Math.max(0, Math.round(sec));
    let m = Math.floor(s / 60);
    let r = s % 60;
    return pad2(m) + ":" + pad2(r);
}

/**
 * 强容错时间解析（兼容放大图中白色“福”字粘连在第一位数字前产生的假十位数，如 "703:16" -> 3分16秒）
 */
function parseSec(txt) {
    if (!txt) return 0;
    let s = String(txt)
        .replace(/[Oo〇○Qd]/g, "0")
        .replace(/[lI|!]/g, "1")
        .replace(/：/g, ":")
        .replace(/\s+/g, "");

    let m = s.match(/(\d{1,2}):(\d{2})/);
    if (m) {
        let mmStr = m[1];
        let mm = parseInt(mmStr, 10), ss = parseInt(m[2], 10);
        if (mm > 15 && mmStr.length === 2) {
            mm = parseInt(mmStr.slice(1), 10);
        }
        if (mm <= 15 && ss < 60 && (mm * 60 + ss) >= 1) return mm * 60 + ss;
    }
    let m2 = s.match(/(\d{1,2})分(?:(\d{1,2})秒?)?/);
    if (m2) {
        let mm = parseInt(m2[1], 10);
        let ss = m2[2] ? parseInt(m2[2], 10) : 0;
        let v = mm * 60 + ss;
        if (mm <= 15 && ss < 60 && v >= 1) return v;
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
    t = t.replace(/^[A-Za-z0-9](?=[\u4e00-\u9fa5])/, "");
    t = t.replace(/([\u4e00-\u9fa5])\1+/g, "$1");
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
        if (ka === kb || ca.indexOf(kb) !== -1 || cb.indexOf(ka) !== -1) return true;
    }
    return false;
}

function roomKey(name) {
    return coreKey(cleanName(name)) + (cleanName(name).indexOf("户外") !== -1 ? "@out" : "");
}

function shortName(n) {
    let c = cleanName(n);
    if (c.length > 5) c = c.slice(0, 5);
    return c;
}

// ==================== 7. 左上角福袋识别（含券排除 + 放大图色彩结构） ====================

const STRUCT_KWS = ["一键发表评论", "后开奖", "立即参与", "去完成", "任务已完成",
    "请勿离开直播间", "福袋奖品", "超级福袋"];

function findFudai(light, minX) {
    let lo = minX || 0;
    let y1 = Math.floor(H * C.iconY1);
    let y2 = Math.floor(H * C.iconY2);
    let xMax = Math.floor(W * C.scanXMax);

    // 1) 极速无障碍节点
    let re = /(\d{1,2})\s*[:：]\s*(\d{2})/;
    let node = null;
    try {
        node = descMatches(re).boundsInside(lo, y1, xMax, y2).findOne(40);
        if (!node) node = textMatches(re).boundsInside(lo, y1, xMax, y2).findOne(40);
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
                    y: b.centerY() - Math.floor(H * C.iconOffsetY),
                    remainSec: sec, tag: txt, state: tagStateOf(txt), src: "node"
                };
            }
        }
    }

    // 2) 胶囊窄带 2.4 倍微距 OCR（覆盖 1~4 号位置）
    let bandT = Math.floor(H * C.pillY);
    let bandH = Math.floor(H * C.pillH);
    let slots = [
        [Math.max(lo, Math.floor(W * C.slotA_L)), Math.floor(W * C.slotA_W)],
        [Math.max(lo, Math.floor(W * C.slotB_L)), Math.floor(W * C.slotB_W)]
    ];
    let pending = null;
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
            if (sec >= 1) {
                return {
                    x: it.x, y: bandT - Math.floor(H * C.iconOffsetY),
                    remainSec: sec, tag: it.text, state: tagStateOf(it.text), src: "pill"
                };
            }
            let st = tagStateOf(it.text);
            if (st) {
                if (!pending) pending = { x: it.x, y: bandT - Math.floor(H * C.iconOffsetY), remainSec: 0, tag: it.text, state: st, src: "pillTag" };
            } else if (it.text.indexOf("福袋") !== -1) {
                if (!pending) pending = { x: it.x, y: bandT - Math.floor(H * C.iconOffsetY), remainSec: 0, tag: it.text, state: "", src: "pillWord" };
            }
        }
    }
    if (pending) return pending;
    if (light) return null;

    // 3) 常规高度带兜底
    let items3 = ocrRegion(Math.max(0, lo), y1, Math.min(W, xMax - lo), y2 - y1, 1.0);
    for (let i = 0; i < items3.length; i++) {
        let it = items3[i];
        if (it.x < lo) continue;
        if (isCouponTag(it.text)) continue;
        let sec = parseSec(it.raw || it.text);
        if (sec >= 1) {
            return { x: it.x, y: it.y - Math.floor(H * C.iconOffsetY), remainSec: sec, tag: it.text, state: tagStateOf(it.text), src: "band" };
        }
        let st = tagStateOf(it.text);
        if (st) return { x: it.x, y: it.y - Math.floor(H * C.iconOffsetY), remainSec: 0, tag: it.text, state: st, src: "bandTag" };
    }

    // 4) 基于 03:16 放大图的粉紫色图标找色兜底
    return findFudaiByColor(lo);
}

function findFudaiByColor(minX) {
    try {
        let frame = getFrame();
        if (!frame) return null;
        let startX = Math.max(Math.floor(W * 0.02), minX || 0);
        let regY = Math.floor(H * 0.115);
        let regW = Math.floor(W * 0.52) - startX;
        let regH = Math.floor(H * 0.058);
        if (regW <= 20) return null;
        let tpls = [
            { first: "#EE60C2", offsets: [[6, 3, "#F664BC"], [-4, -8, "#B49CF8"], [2, -3, "#FFEFF8"]], th: 38 },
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

// ==================== 8. 弹窗读取 / 实时找袋开窗 / 报名 / 关窗 ====================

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
    return s.replace(/超级福袋/g, "").replace(/福袋奖品/g, "").replace(/福袋/g, "")
        .replace(/奖品/g, "").replace(/恭喜/g, "").replace(/获得/g, "");
}

function pickPopupCountdown(items, pillSec) {
    let anchorY = -1;
    for (let i = 0; i < items.length; i++) {
        if (items[i].text.indexOf("后开奖") !== -1 || items[i].text.indexOf("开奖") !== -1) {
            anchorY = items[i].y; break;
        }
    }
    let anchored = [];
    for (let i = 0; i < items.length; i++) {
        let sec = parseSec(items[i].raw || items[i].text);
        if (sec < 2) continue;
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
    if (pillSec && pillSec > 0) return pillSec;
    return 0;
}

function readPopupDetail(pillSec) {
    let top = Math.floor(H * C.popupTop);
    let hh = Math.floor(H * C.popupH);
    let items = ocrRegion(0, top, W, hh, 1.0);
    let full = "";
    let prizeAll = "";
    let joinBtn = null;
    let structHit = 0;
    for (let i = 0; i < items.length; i++) {
        let it = items[i];
        let t = it.text;
        full += t + " ";
        if (t.indexOf("一键发表") !== -1 || t.indexOf("发表评论") !== -1 || t.indexOf("一键发") !== -1) {
            if (!joinBtn) joinBtn = it;
        }
        if (!isTaskLine(t)) {
            let s = stripTitle(t);
            if (s) prizeAll += s + " ";
        }
    }
    for (let k = 0; k < STRUCT_KWS.length; k++) {
        if (full.indexOf(STRUCT_KWS[k]) !== -1) structHit++;
    }
    let isF = (structHit >= 1) &&
        (full.indexOf("福袋") !== -1 || full.indexOf("后开奖") !== -1 || full.indexOf("一键发表评论") !== -1 ||
            full.indexOf("请勿离开直播间") !== -1 || full.indexOf("任务已完成") !== -1);

    let joinedFlag = (full.indexOf("任务已完成") !== -1 || full.indexOf("请勿离开直播间") !== -1 ||
        full.indexOf("参与成功") !== -1 || full.indexOf("已参与抽奖") !== -1 || full.indexOf("失去抽奖资格") !== -1);
    if (!joinedFlag && full.indexOf("已参与") !== -1) {
        let noPeople = full.split("人已参与").join("");
        if (noPeople.indexOf("已参与") !== -1) joinedFlag = true;
    }
    return {
        items: items,
        full: full,
        prizeText: prizeAll.trim(),
        minSec: pickPopupCountdown(items, pillSec),
        isFudai: isF,
        joinBtn: joinBtn,
        joined: joinedFlag,
        fanClubBtn: (full.indexOf("加入粉丝团") !== -1 || full.indexOf("加入购物粉丝团") !== -1),
        hasCommentBtn: (full.indexOf("一键发表评论") !== -1 || full.indexOf("发表评论") !== -1 || joinBtn !== null)
    };
}

function isCouponPopup(s) {
    if (!s) return false;
    if (s.indexOf("福袋") !== -1 || s.indexOf("后开奖") !== -1) return false;
    let kws = ["满减", "立即使用", "开心收下", "去使用", "优惠券", "领券", "红包", "翻卡", "券后", "元券", "立减", "购物金"];
    for (let i = 0; i < kws.length; i++) if (s.indexOf(kws[i]) !== -1) return true;
    return false;
}

function isCouponX(room, x) {
    if (!room || !room.couponXs) return false;
    for (let i = 0; i < room.couponXs.length; i++) {
        if (Math.abs(room.couponXs[i] - x) < W * 0.05) return true;
    }
    return false;
}

function memoCouponX(room, x) {
    if (!room) return;
    if (!room.couponXs) room.couponXs = [];
    room.couponXs.push(x);
    if (room.couponXs.length > 6) room.couponXs.shift();
}

function closePopup() {
    safeClick(Math.floor(W * 0.45), Math.floor(H * 0.24), 10, true);
    pauseSleep(260);
    let d = readPopupDetail(0);
    if (d.isFudai) {
        safeClick(Math.floor(W * 0.45), Math.floor(H * 0.20), 10, true);
        pauseSleep(260);
    }
    return true;
}

/**
 * 【修复 v17 到点不点开福袋的根因】：
 * 每次开窗前强制实时扫描一次 findFudai(false, 0) 获取当前最新的福袋坐标，
 * 绝不盲目信任几分钟前的旧坐标！
 */
function ensurePopupOpen(room, bag) {
    let d0 = readPopupDetail(bag ? bag.remainSec : 0);
    if (d0.isFudai) return "OK";

    // 强制实时重新扫描左上角福袋最新位置
    dropFrame();
    let freshBag = findFudai(false, 0);
    let cand = freshBag || ((bag && bag.x > 0) ? bag : null);
    if (!cand) {
        log("未找到福袋图标，无法开弹窗");
        return "NO_ICON";
    }

    let tries = [];
    if (isCouponX(room, cand.x)) {
        let alt = findFudai(false, cand.x + Math.floor(W * 0.04));
        tries.push(alt ? alt : cand);
    } else {
        tries.push(cand);
    }

    let offs = [[0, 0], [0, -Math.floor(H * 0.016)], [0, Math.floor(H * 0.016)], [Math.floor(W * 0.012), 0]];
    for (let ti = 0; ti < tries.length; ti++) {
        let c = tries[ti];
        for (let oi = 0; oi < offs.length; oi++) {
            waitIfPaused();
            safeClick(c.x + offs[oi][0], c.y + offs[oi][1], 5, true);
            pauseSleep(random(650, 880));
            let d = readPopupDetail(cand.remainSec || 0);
            if (d.isFudai) return "OK";
            if (isCouponPopup(d.full)) {
                log("点到券弹窗，关闭并拉黑该位置");
                memoCouponX(room, c.x);
                closePopup();
                return "COUPON";
            }
            if (isLoadingScreen()) pauseSleep(900);
        }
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
        log("点击[一键发表评论]（底部粉红按钮色带 Y=" + band.y + "）");
        safeClick(band.x, band.y, 5, true);
        return true;
    }
    log("点击[一键发表评论]（底部固定中心兜底）");
    safeClick(Math.floor(W * 0.5), Math.floor(H * C.joinBtnY), 5, true);
    return true;
}

function clickFanClub(d) {
    for (let i = 0; i < d.items.length; i++) {
        let t = d.items[i].text;
        if (t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("加入粉丝团") !== -1) {
            log("自动点击[" + t + "]（消耗 1 抖币）");
            safeClick(d.items[i].x, d.items[i].y, 5, true);
            pauseSleep(1200);
            let sub = ocrRegion(0, Math.floor(H * 0.30), W, Math.floor(H * 0.42), 1.0);
            for (let k = 0; k < sub.length; k++) {
                let st = sub[k].text;
                if (st.indexOf("确认") !== -1 || st.indexOf("同意") !== -1 || st.indexOf("立即加入") !== -1) {
                    safeClick(sub[k].x, sub[k].y, 5, true);
                    pauseSleep(900);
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
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("▶ 开始压哨报名 [" + room.name + "] 剩余 " + fmtSec(rem));

    for (let attempt = 1; attempt <= 3; attempt++) {
        waitIfPaused();

        let opened = ensurePopupOpen(room, bag);
        if (opened === "COUPON") continue;
        if (opened !== "OK") {
            log("第 " + attempt + " 次：弹窗未打开，重试");
            continue;
        }

        let d = readPopupDetail(bag ? bag.remainSec : 0);
        if (!d.isFudai) {
            closePopup();
            continue;
        }
        if (d.minSec > 0) {
            let e2 = Date.now() + d.minSec * 1000;
            if (room.endAt <= 0 || Math.abs(e2 - room.endAt) < 40000) {
                room.endAt = e2;
                if (!room.bagKey) room.bagKey = room.key + "#" + Math.round(room.endAt / 1000);
            }
        }
        if (d.joined) {
            room.isJoined = true;
            room.joinedAt = Date.now();
            bindGoodShop(room);
            countJoinOnce(room, "弹窗回读：任务已完成");
            closePopup();
            return true;
        }

        if (room.prizeOK === null && storage.get("onlyTargetPrize", true)) {
            let src2 = d.prizeText || d.full;
            let j2 = judgePrize(src2);
            room.prizeOK = j2.target;
            room.prizeText = (d.prizeText || "").slice(0, 24);
            if (!j2.target) {
                markBadRoom(room);
                closePopup();
                return false;
            }
            bindGoodShop(room);
        }

        let fcMode = storage.get("fanClubMode", "off");
        if (d.fanClubBtn) {
            if (fcMode === "auto") {
                clickFanClub(d);
                let d2 = readPopupDetail(bag ? bag.remainSec : 0);
                if (d2.joined) {
                    room.isJoined = true;
                    room.joinedAt = Date.now();
                    bindGoodShop(room);
                    countJoinOnce(room, "加入粉丝团后回读已报名");
                    closePopup();
                    return true;
                }
                d = d2;
            } else if (!d.hasCommentBtn) {
                log("需加粉丝团且策略=跳过 → 放弃本房");
                room.needFanClub = true;
                markBadRoom(room);
                closePopup();
                return false;
            }
        }

        clickJoinButton(d);
        pauseSleep(random(1400, 2000));

        if (verifyJoined(room, bag)) {
            room.isJoined = true;
            room.joinedAt = Date.now();
            bindGoodShop(room);
            countJoinOnce(room, "点击后回读确认");
            closePopup();
            return true;
        }
        log("第 " + attempt + " 次：回读未确认，重试");
        closePopup();
        pauseSleep(350);
    }

    log("⚠ [" + room.name + "] 3 次报名均未通过校验");
    return false;
}

// ==================== 9. 奖品判定与店名绑定 ====================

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

    let blacks = [];
    for (let i = 0; i < PRIZE_BLACK_BASE.length; i++) blacks.push(PRIZE_BLACK_BASE[i]);
    let extraB = String(storage.get("prizeBlackWords", "") || "").split(/[,，]/);
    for (let i = 0; i < extraB.length; i++) {
        let e = normalizePrize(extraB[i]);
        if (e.length >= 1) blacks.push(e);
    }
    let cleaned = s;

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

function bindGoodShop(room) {
    if (!room || !storage.get("bindShopPrize", true)) return;
    room.prizeOK = true;
    room.isBoundGoodShop = true;
    goodShopMap[room.key] = true;
}

function isGoodShopBound(room) {
    if (!room || !storage.get("bindShopPrize", true)) return false;
    if (storage.get("patrolMode", "sequential") === "fixed") return true;
    if (room.isBoundGoodShop || goodShopMap[room.key]) {
        room.isBoundGoodShop = true;
        return true;
    }
    return false;
}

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
    let min = minutes || parseInt(storage.get("badPrizeSkipMin", 30), 10) || 30;
    badRoomUntil[room.key] = Date.now() + min * 60000;
    delete goodShopMap[room.key];
    room.isBoundGoodShop = false;
    log("[" + room.name + "] 记入免进名单 " + min + " 分钟");
}

// ==================== 10. 房间模型与时间片最优调度 ====================

function newRoom(name, pos) {
    let nm = cleanName(name) || name;
    let r = {
        name: nm,
        key: roomKey(nm),
        matchKey: "",
        pos: pos,
        bagKey: "",
        endAt: 0,
        joinTargetSec: 0,
        prizeOK: null,
        prizeText: "",
        isBoundGoodShop: false,
        bagState: "UNKNOWN",     // UNKNOWN(需刷新/重扫) / SEEN / NONE
        noneUntil: 0,
        isJoined: false,
        joinedAt: 0,
        countedBagKey: "",
        winBagKey: "",
        needFanClub: false,
        flowCount: 0,
        couponXs: [],
        visitCount: 0,
        failEnterCount: 0,
        lastCheckedAt: 0,
        lastSeenAt: 0
    };
    if (isGoodShopBound(r)) {
        r.prizeOK = true;
    }
    return r;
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
            if (!sameShop(order[at], seen)) order[at] = seen;
        } else order.push(seen);
        curPos = at;
    } else {
        order.splice(curPos, 0, seen);
    }
    curName = seen;
}

function joinWindowOf(room) {
    if (!room.joinTargetSec || room.joinTargetSec <= 0) {
        let a = parseInt(storage.get("joinMinSec", 48), 10) || 48;
        let b = parseInt(storage.get("joinMaxSec", 59), 10) || 59;
        if (a > b) { let t = a; a = b; b = t; }
        room.joinTargetSec = random(a, b);
    }
    return room.joinTargetSec;
}

/**
 * 单调递减时间同步器（免疫放大图白色“福”字粘连导致的异常向上跳变）
 */
function syncBag(room, endAt) {
    let now = Date.now();
    if (!endAt || endAt <= now) return false;

    if (room.endAt > 0 && room.endAt > now - 20000) {
        let diffSec = (endAt - room.endAt) / 1000;
        // 同一轮福袋：禁止向上跳变超过 12 秒，允许向下校准
        if (diffSec <= 12 && diffSec >= -60) {
            room.endAt = endAt;
            room.lastSeenAt = now;
            room.bagState = "SEEN";
            if (isGoodShopBound(room)) room.prizeOK = true;
            return false;
        }
        if (diffSec > 12 && diffSec <= 120) {
            // 可能是“福”字粘连造成的误读跳变，丢弃
            return false;
        }
    }

    // 确认是新的一轮福袋
    room.endAt = endAt;
    room.bagKey = room.key + "#" + Math.round(endAt / 1000);
    room.joinTargetSec = 0;
    room.isJoined = false;
    room.joinedAt = 0;
    room.prizeOK = isGoodShopBound(room) ? true : null;
    room.prizeText = isGoodShopBound(room) ? "已绑定鱼竿店" : "";
    room.needFanClub = false;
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
    room.prizeOK = isGoodShopBound(room) ? true : null;
    room.prizeText = isGoodShopBound(room) ? "已绑定鱼竿店" : "";
    room.isJoined = false;
    room.joinedAt = 0;
    room.flowCount = 0;
    room.bagState = "UNKNOWN";
}

function judgeRoomPrize(room, bag) {
    if (isGoodShopBound(room)) {
        room.prizeOK = true;
        return true;
    }
    if (room.prizeOK !== null) return room.prizeOK;
    if (!storage.get("onlyTargetPrize", true)) {
        room.prizeOK = true;
        return true;
    }

    let opened = ensurePopupOpen(room, bag);
    if (opened !== "OK") {
        let asTarget = storage.get("unknownAsTarget", true);
        room.prizeOK = asTarget ? true : false;
        return room.prizeOK;
    }

    let d = readPopupDetail(bag ? bag.remainSec : 0);
    if (d.joined) {
        room.isJoined = true;
        room.joinedAt = Date.now();
        bindGoodShop(room);
        countJoinOnce(room, "弹窗显示已报名");
        closePopup();
        return true;
    }
    if (d.minSec > 0) {
        let e2 = Date.now() + d.minSec * 1000;
        if (room.endAt <= 0 || Math.abs(e2 - room.endAt) < 40000) {
            room.endAt = e2;
            if (!room.bagKey) room.bagKey = room.key + "#" + Math.round(room.endAt / 1000);
        }
    }

    let fcMode = storage.get("fanClubMode", "off");
    if (d.fanClubBtn && !d.hasCommentBtn && fcMode !== "auto") {
        room.needFanClub = true;
        room.prizeOK = false;
        markBadRoom(room);
        closePopup();
        return false;
    }

    let src = d.prizeText || d.full;
    let j = judgePrize(src);
    room.prizeOK = j.target;
    room.prizeText = (d.prizeText || "").slice(0, 24);
    log("[" + room.name + "] 奖品判定 " + (j.target ? "✅鱼竿" : "❌非目标") + " | " + j.reason + " | " + room.prizeText);
    if (j.target) {
        bindGoodShop(room);
    } else {
        markBadRoom(room);
    }
    closePopup();
    return room.prizeOK;
}

function travelCostSec(target) {
    let ti = indexInOrder(target.name);
    let steps = 2;
    if (ti !== -1 && curPos !== -1) steps = Math.abs(ti - curPos);
    return steps * 1.5 + 2.5;
}

/**
 * 检查队列中是否有其他房间剩余时间 <= urgentThresholdSec（如 150 秒）：
 * 解决你的核心痛点：3房开奖后，若1房只剩60秒(<=150s)，绝不在3房等新福袋，立刻切去1房！
 */
function findUrgentOtherRoom(excludeRoom) {
    let now = Date.now();
    let urgentLimit = parseInt(storage.get("urgentThresholdSec", 150), 10) || 150;
    let best = null, minRem = 9999;

    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (excludeRoom && sameShop(r.name, excludeRoom.name)) continue;
        if (isBadRoom(r.key)) continue;
        if (r.isJoined) continue;
        if (r.endAt > now + 12000 && r.prizeOK === true) {
            let rem = (r.endAt - now) / 1000;
            if (rem <= urgentLimit && rem < minRem) {
                minRem = rem;
                best = { room: r, rem: rem };
            }
        }
    }
    return best;
}

function chooseNext(cur) {
    let now = Date.now();
    let urgentLimit = parseInt(storage.get("urgentThresholdSec", 150), 10) || 150;
    let cands = [];
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (isBadRoom(r.key)) continue;
        if (!r.endAt || r.endAt <= now + 8000) continue;
        if (r.prizeOK !== true) continue;
        if (r.isJoined) continue;
        if ((r.flowCount || 0) >= 2) continue;
        let rem = (r.endAt - now) / 1000;
        let cost = travelCostSec(r);
        if (rem - cost < 14) continue;
        cands.push({ room: r, rem: rem, cost: cost, score: rem - cost });
    }
    cands.sort(function (a, b) { return a.score - b.score; });

    if (cands.length > 0) {
        let best = cands[0];
        if (sameShop(best.room.name, cur.name)) {
            return { action: "STAY", room: best.room, rem: best.rem, cost: best.cost };
        }
        // 别的房间进入急件抢先阈值 (默认 150s)，立刻前往守候！
        if (best.rem <= urgentLimit) {
            return { action: "GO", room: best.room, rem: best.rem, cost: best.cost };
        }
        return { action: "PATROL", room: best.room, rem: best.rem, cost: best.cost };
    }

    if (storage.get("rescanUnknown", true)) {
        let u = pickRescanRoom(cur);
        if (u) return { action: "RESCAN", room: u, rem: 0, cost: 0 };
    }
    return { action: "IDLE", room: null, rem: 0, cost: 0 };
}

function pickRescanRoom(cur) {
    let now = Date.now();
    let best = null, bestScore = -1e9;
    let srcList = (order.length > 0) ? order : rooms.map(r => r.name);
    for (let i = 0; i < srcList.length; i++) {
        let r = findRoomByName(srcList[i]);
        if (!r) continue;
        if (cur && sameShop(r.name, cur.name)) continue;
        if (isBadRoom(r.key)) continue;
        if (r.endAt > now && r.prizeOK === true) continue;
        let unknown = (r.bagState === "UNKNOWN");
        let stale = now - (r.lastCheckedAt || 0);
        if (!unknown && stale < 60000) continue;
        if (r.bagState === "NONE" && r.noneUntil > now) continue;
        let dist = 1;
        let ti = indexInOrder(r.name);
        if (ti !== -1 && curPos !== -1) dist = Math.abs(ti - curPos);
        let score = (unknown ? 1000 : 0) + stale / 1000 - dist * 20;
        if (score > bestScore) { bestScore = score; best = r; }
    }
    return best;
}

// ==================== 11. 页面与导航 ====================

function isLiveList() {
    try {
        let n = textContains("正在直播").boundsInside(0, 0, W, Math.floor(H * 0.16)).findOne(40);
        if (n) return true;
    } catch (e) { }
    let items = ocrRegion(Math.floor(W * 0.28), Math.floor(H * 0.028), Math.floor(W * 0.44), Math.floor(H * 0.062), 1.0);
    for (let i = 0; i < items.length; i++) {
        if (items[i].text.indexOf("正在直播") !== -1) return true;
    }
    return false;
}

function readTitle() {
    if (isLiveList()) return "";
    let items = ocrRegion(Math.floor(W * C.titleL), Math.floor(H * C.titleT), Math.floor(W * C.titleW), Math.floor(H * C.titleH), 1.6);
    let s = "";
    for (let i = 0; i < items.length; i++) {
        if (isNoiseTitle(items[i].text)) continue;
        s += items[i].text;
    }
    return cleanName(s);
}

function ensureLiveList() {
    if (isLiveList()) return true;
    for (let i = 0; i < 3; i++) {
        safeClick(Math.floor(W * C.closeBtnX), Math.floor(H * C.closeBtnY), 3, true);
        pauseSleep(900);
        if (isLiveList()) return true;
    }
    return isLiveList();
}

function enterFirstRoomFromList() {
    let pts = [[0.25, 0.32], [0.75, 0.32], [0.25, 0.55], [0.75, 0.55]];
    for (let i = 0; i < pts.length; i++) {
        safeClick(Math.floor(W * pts[i][0]), Math.floor(H * pts[i][1]), 8, true);
        pauseSleep(1200);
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
    pauseSleep(v ? 100 : 260);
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
        items = ocrRegion(0, top, half, hh, 1.0).concat(ocrRegion(half, top, W - half, hh, 1.0));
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
        for (let k = 0; k < res.length; k++) if (res[k].text.indexOf("直播中") !== -1) return true;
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
                pauseSleep(1100);
                if (!isLiveList()) return true;
            }
        }
        let cards = scanListCards();
        for (let i = 0; i < cards.length; i++) {
            if (!sameShop(cards[i].text, targetName)) continue;
            safeClick(cards[i].cx, cards[i].cy, 8, true);
            pauseSleep(1100);
            if (!isLiveList()) return true;
        }
        if (atListBottom()) {
            if (!rewound) { rewound = true; scrollListToTop(); continue; }
            break;
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        pauseSleep(850);
    }
    return false;
}

function slideOne(dirn) {
    waitIfPaused();
    if (isFudaiPopupOpenFast()) closePopup();
    swipeOne(dirn);
    dropFrame();
    pauseSleep(random(650, 950));
    let name = readTitle();
    if (!name) {
        pauseSleep(400);
        dropFrame();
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
    log("→ 切往 " + shortName(targetName));
    for (let step = 0; step < 10; step++) {
        waitIfPaused();
        let here = readTitle();
        if (here && sameShop(here, targetName)) return true;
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
            if (enterFromListByName(targetName)) return true;
            return false;
        }
        dir = d;
        syncOrder(after, d);
        if (sameShop(after, targetName)) return true;
    }
    return false;
}

// ==================== 12. 房间等待(含未知房强刷) / 结果弹窗 / 锁房 / 开奖后分流 ====================

function forceSwipeRefreshInPlace() {
    let n0 = readTitle();
    slideOne(1);
    pauseSleep(550);
    let n1 = readTitle();
    if (n0 && n1 && !sameShop(n0, n1)) {
        slideOne(-1);
        pauseSleep(600);
    }
}

/**
 * 进房等待福袋：
 * - 若该房间之前是开奖后跳走的“UNKNOWN”状态（可能遇到新福袋不显示Bug），
 *   前 4 秒未见福袋时自动执行一次原地上下滑强刷，把卡住的新福袋刷出来！
 */
function waitBagInRoom(room) {
    let now = Date.now();
    room.visitCount++;
    let enterSec = parseInt(storage.get("enterWaitSec", 12), 10) || 12;
    let waitMs;
    if (room.bagState === "SEEN" && room.endAt > now) waitMs = 3000;
    else if (room.bagState === "NONE" && room.noneUntil > now) waitMs = 1500;
    else waitMs = enterSec * 1000;

    let didSwipeRefresh = false;
    let start = Date.now();
    while (Date.now() - start < waitMs) {
        waitIfPaused();
        let b = findFudai(false, 0);
        if (b) {
            pauseSleep(250);
            let b2 = findFudai(true, 0);
            if (!b2) continue;
            return b2;
        }

        // 若是之前开奖后未刷出的 UNKNOWN 房间，等了 4 秒还没出袋，自动上下滑强刷一次！
        if (!didSwipeRefresh && room.bagState === "UNKNOWN" && room.visitCount > 1 && (Date.now() - start > 4000)) {
            didSwipeRefresh = true;
            log("[" + room.name + "] 待重扫房间4s未见袋，执行上下滑强刷挂件");
            forceSwipeRefreshInPlace();
        }

        if (isLoadingScreen()) { pauseSleep(700); continue; }
        pauseSleep(450);
    }
    return null;
}

function syncJoinedFromPill(room) {
    if (room.isJoined) return;
    if (Date.now() - room.joinedAt < 15000) return;
    room.isJoined = true;
    room.joinedAt = Date.now();
    countJoinOnce(room, "左上角显示已参与");
}

function handleResult(room, force) {
    if (!room) return "NONE";
    let now = Date.now();
    if (!force) {
        if (room.endAt <= 0) return "NONE";
        if (now < room.endAt - 15000) return "NONE";
        if (now > room.endAt + 30000) return "NONE";
    }

    let knowNode = null;
    try {
        knowNode = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.85)).findOne(40);
        if (!knowNode) knowNode = descContains("我知道了").findOne(40);
    } catch (e) { }

    let items = ocrRegion(0, Math.floor(H * C.resultTop), W, Math.floor(H * C.resultH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";

    let winStrong = (full.indexOf("填写地址") !== -1 || full.indexOf("收货地址") !== -1 || full.indexOf("去填写") !== -1);
    let winWeak = (full.indexOf("立即领取") !== -1) &&
        (full.indexOf("中奖") !== -1 || full.indexOf("恭喜") !== -1 || full.indexOf("福袋") !== -1);
    let isWin = winStrong || winWeak;
    let isLose = (full.indexOf("未中奖") !== -1 || full.indexOf("好运在路上") !== -1 ||
        full.indexOf("没有中奖") !== -1 || full.indexOf("谢谢参与") !== -1 ||
        full.indexOf("等1人抽中") !== -1 || full.indexOf("差一点") !== -1);

    if (!isWin && !isLose && !knowNode) {
        if (isCouponPopup(full)) {
            closeResultPopup(false);
        }
        return "NONE";
    }

    if (isWin) {
        if (!room.bagKey) room.bagKey = room.key + "#" + Math.round((room.endAt || Date.now()) / 1000);
        if (room.winBagKey !== room.bagKey) {
            room.winBagKey = room.bagKey;
            let n = (parseInt(storage.get("winCount", 0), 10) || 0) + 1;
            storage.put("winCount", n);
            refreshStatUI();
            log("🎉🎉 中奖! [" + room.name + "] 累计 " + n + " 次，已截图");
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

    log("[" + room.name + "] 本轮未中奖，已秒关结果窗");
    closeResultPopup(true);
    return "LOSE";
}

function closeResultPopup(aggressive) {
    try {
        let n = textContains("我知道了").findOne(50);
        if (n) {
            let b = n.bounds();
            safeClick(b.centerX(), b.centerY(), 5, true);
            pauseSleep(400);
            return true;
        }
    } catch (e) { }
    let items = ocrRegion(0, Math.floor(H * C.resultTop), W, Math.floor(H * C.resultH), 1.0);
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text;
        if (t.indexOf("我知道了") !== -1 || t.indexOf("知道啦") !== -1 || t === "×" || t === "X") {
            safeClick(items[i].x, items[i].y, 5, true);
            pauseSleep(400);
            return true;
        }
    }
    safeClick(Math.floor(W * 0.5), Math.floor(H * 0.578), 6, true);
    pauseSleep(400);
    if (aggressive) {
        try { back(); } catch (e) { }
        pauseSleep(400);
    }
    return false;
}

/**
 * 锁房等开奖（支持尚未报名时在最后压哨窗口内实时触发 joinFlow 报名！）
 */
function lockUntilDraw(room) {
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("🔒 锁房守候 [" + room.name + "] 剩余 " + fmtSec(rem));
    updateFloaty("锁房:" + shortName(room.name) + " " + fmtSec(rem));

    let hardStop = Date.now() + 16 * 60 * 1000;
    while (Date.now() < hardStop) {
        waitIfPaused();
        let r = handleResult(room, false);
        if (r !== "NONE") {
            resetRoomBag(room);
            return;
        }

        let b = findFudai(true, 0);
        if (b) {
            if (b.remainSec >= 1) {
                let e2 = Date.now() + b.remainSec * 1000;
                if (room.endAt <= 0 || Math.abs(e2 - room.endAt) < 40000) room.endAt = e2;
            }
            if (b.state === "joined" && !room.isJoined) {
                room.isJoined = true;
                room.joinedAt = Date.now();
                countJoinOnce(room, "左上角显示已参与");
            }
        }

        let left = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : 0;

        // 到达压哨窗口且尚未报名 -> 立即执行实时找袋报名！
        if (!room.isJoined && (room.flowCount || 0) < 3 && left > 1 && left <= joinWindowOf(room)) {
            if (joinFlow(room, b)) {
                continue;
            }
        }

        if (room.endAt > 0 && Date.now() > room.endAt + 18000) break;

        // 最后 15 秒进入静默狙击态，绝不点赞防延迟
        if (left > joinWindowOf(room) + 12 && left > 15) {
            humanLike();
        }
        updateFloaty((room.isJoined ? "等开奖 " : "压哨狙击 ") + fmtSec(Math.max(0, left)));
        pauseSleep(left <= joinWindowOf(room) + 10 ? 350 : 800);
    }

    let t2 = Date.now();
    while (Date.now() - t2 < 10000) {
        if (handleResult(room, true) !== "NONE") break;
        pauseSleep(500);
    }
    resetRoomBag(room);
}

/**
 * 【核心智能分流：实现你的 1房4m / 2房8m / 3房3m 最优决策！】
 * 开奖结束后：
 * 1. 先检查队列里有没有其他房间即将开奖 (rem <= urgentThresholdSec, 默认150s)：
 *    - 有(例如1房只剩60s)：绝不在3房等新福袋，直接标记3房为 UNKNOWN 稍后重扫，立刻返回让主循环切去1房！
 * 2. 若没有其他紧急房间：
 *    - 在当前房上下滑强刷一次(解决新福袋不显示Bug)，等待最多 newBagWaitSec (14s) 读取新福袋时间并绑定！
 */
function afterDrawSmartAction(room) {
    let urgent = findUrgentOtherRoom(room);
    if (urgent) {
        room.bagState = "UNKNOWN";
        room.lastCheckedAt = Date.now();
        log("⚡ [" + room.name + "] 开奖完毕！检测到[" + shortName(urgent.room.name) + "]仅剩 " + fmtSec(urgent.rem) + "，跳过等新袋，直奔该房！");
        return;
    }

    log("[" + room.name + "] 其他房间无急件，上下滑强刷一次等新福袋...");
    updateFloaty("强刷新福袋:" + shortName(room.name));
    forceSwipeRefreshInPlace();

    let maxWait = (parseInt(storage.get("newBagWaitSec", 14), 10) || 14) * 1000;
    let start = Date.now();
    while (Date.now() - start < maxWait) {
        waitIfPaused();
        let b = findFudai(false, 0);
        if (b && b.remainSec >= 2) {
            let isNew = syncBag(room, Date.now() + b.remainSec * 1000);
            if (isNew) {
                log("[" + room.name + "] 新福袋已出现，剩余 " + fmtSec(b.remainSec));
                if (!isGoodShopBound(room)) judgeRoomPrize(room, b);
                return;
            }
        }
        pauseSleep(850);
    }
    room.bagState = "UNKNOWN";
    room.lastCheckedAt = Date.now();
    log("[" + room.name + "] 新福袋暂未显示，标为「未知」稍后重扫");
}

function humanLike() {
    if (!storage.get("randomLike", true)) return;
    if (Date.now() - lastLikeAt < 12000) return;
    if (random(1, 100) > 40) return;
    try { if (textContains("一键发表评论").findOne(20)) return; } catch (e) { }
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
        pauseSleep(random(80, 145));
    }
    pauseSleep(random(350, 700));
}

// ==================== 13. 紧凑型右侧悬浮窗 ====================

function updateFloaty(status) {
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
        let s = (i + 1) + "." + shortName(nm);
        if (!r) { lines.push(s + "  ?"); continue; }
        if (isBadRoom(r.key)) s += " ✘跳过";
        else if (r.isJoined && r.endAt > now) s += " " + fmtSec((r.endAt - now) / 1000) + " 已报";
        else if (r.endAt > now) {
            s += " " + fmtSec((r.endAt - now) / 1000);
            if (r.prizeOK === true) s += " ✔";
            else if (r.prizeOK === false) s += " ✘";
            else s += " ?";
        } else if (r.bagState === "NONE") s += " 无";
        else s += " 未知";
        lines.push(s);
    }
    let joined = parseInt(storage.get("joinCount", 0), 10) || 0;
    ui.run(function () {
        try {
            if (!floatWindow) return;
            let views = [floatWindow.fwL0, floatWindow.fwL1, floatWindow.fwL2, floatWindow.fwL3, floatWindow.fwL4, floatWindow.fwL5];
            for (let i = 0; i < views.length; i++) {
                if (i < lines.length) { views[i].setText(lines[i]); views[i].setVisibility(0); }
                else { views[i].setText(""); views[i].setVisibility(8); }
            }
            floatWindow.fwStat.setText("已抢:" + joined + " | " + (status || "巡查中"));
        } catch (e) { }
    });
}

function initFloaty() {
    try {
        floatWindow = floaty.rawWindow(
            <frame bg="#CC000000" padding="5 4" cornerRadius="6dp">
                <vertical w="136dp" margin="0" padding="0">
                    <text text="福袋助手 v18.0" textColor="#7FD1FF" textSize="9sp" textStyle="bold" includeFontPadding="false"/>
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
            isPaused = false;
            threads.start(function () { stopAll(); });
        });
    } catch (e) {
        floatWindow = null;
    }
}

// ==================== 14. 主循环（模式C主力 + B/A共用内核） ====================

function matchesConfigured(text, room) {
    if (!text || !room) return false;
    if (sameShop(text, room.name)) return true;
    let mk = String(room.matchKey || "").trim();
    if (!mk) return false;
    let parts = mk.split("*");
    let pos = 0, hit = 0;
    for (let i = 0; i < parts.length; i++) {
        let p = parts[i].trim();
        if (!p) continue;
        let idx = text.indexOf(p, pos);
        if (idx === -1) return false;
        pos = idx + p.length;
        hit++;
    }
    return hit > 0;
}

function findConfiguredRoom(text) {
    for (let i = 0; i < rooms.length; i++) {
        if (matchesConfigured(text, rooms[i])) return rooms[i];
    }
    return null;
}

function initRoomsForModeB() {
    rooms = [];
    order = [];
    for (let i = 0; i < 6; i++) {
        let cfg = getFixedRoomCfg(i);
        if (cfg && cfg.enabled) {
            let r = newRoom(cfg.name, i);
            r.matchKey = sanitizeMatchKey(cfg.name, cfg.matchKey);
            r.prizeOK = true;
            r.isBoundGoodShop = true;
            rooms.push(r);
            order.push(r.name);
        }
    }
    if (rooms.length === 0) {
        let c0 = getFixedRoomCfg(0);
        let r0 = newRoom(c0.name, 0);
        r0.matchKey = sanitizeMatchKey(c0.name, c0.matchKey);
        r0.prizeOK = true;
        r0.isBoundGoodShop = true;
        rooms.push(r0);
        order.push(r0.name);
    }
}

function mainLoop() {
    let mode = storage.get("patrolMode", "sequential");
    let maxN = parseInt(storage.get("patrolMaxN", 3), 10) || 3;
    maxN = Math.max(1, Math.min(6, maxN));
    let idleMin = parseInt(storage.get("maxIdleMin", 20), 10) || 20;
    let idleMs = idleMin * 60 * 1000;

    if (mode === "fixed") {
        initRoomsForModeB();
        maxN = rooms.length;
    }

    log("=== v18.0 启动 [" + mode + "]：巡查 " + maxN + " 间，报名窗口 " +
        storage.get("joinMinSec", 48) + "~" + storage.get("joinMaxSec", 59) + "s ===");

    lastFoundBagGlobalAt = Date.now();

    if (isLiveList()) {
        if (mode === "fixed" && rooms.length > 0) {
            enterFromListByName(rooms[0].name);
        } else {
            enterFirstRoomFromList();
        }
        pauseSleep(1400);
    }

    let t0 = readTitle();
    if (t0) {
        if (mode !== "fixed") {
            syncOrder(t0, 1);
            getOrCreateRoom(t0, curPos);
        } else {
            curName = t0;
        }
    }

    let stopCnt = 0;
    let guard = 0;

    while (true) {
        waitIfPaused();
        guard++;
        if (guard > 200000) break;

        if (Date.now() - lastFoundBagGlobalAt > idleMs) {
            log("连续 " + idleMin + " 分钟没有目标福袋，自动停止");
            if (storage.get("autoHome", false)) { try { home(); } catch (e) { } }
            break;
        }

        // 1) 读取当前所在房间
        let here = readTitle();
        if (!here) {
            if (isLiveList()) {
                if (mode === "fixed" && rooms.length > 0) enterFromListByName(rooms[0].name);
                else enterFirstRoomFromList();
                pauseSleep(1400);
                continue;
            }
            if (isLoadingScreen()) { pauseSleep(1200); continue; }
            pauseSleep(500);
            here = readTitle();
            if (!here) {
                ensureLiveList();
                enterFirstRoomFromList();
                pauseSleep(1200);
                continue;
            }
        }

        let room = null;
        if (mode === "fixed") {
            room = findConfiguredRoom(here);
            if (!room) {
                // 模式B下如果在未勾选的房间，直接跳往队列里的下一个指定房间
                let nextFixed = pickRescanRoom(null) || rooms[0];
                if (storage.get("switchMethod", "swipe") === "list") {
                    enterFromListByName(nextFixed.name);
                } else {
                    travelTo(nextFixed.name);
                }
                pauseSleep(900);
                continue;
            }
            curName = room.name;
            curPos = indexInOrder(room.name);
        } else {
            if (curName && !sameShop(here, curName) && curPos >= 0) syncOrder(here, dir);
            else if (!curName) syncOrder(here, dir);
            else curName = here;
            room = getOrCreateRoom(here, curPos);
        }

        // 2) 检查是否有结算弹窗，若有则清理并执行“急件优先 / 强刷等新袋”分流
        let rr = handleResult(room, false);
        if (rr !== "NONE") {
            resetRoomBag(room);
            afterDrawSmartAction(room);
            continue;
        }

        // 3) 若当前房间已知是非目标礼品店（30分钟免进），见名秒滑过，不检测福袋！
        if (isBadRoom(room.key)) {
            updateFloaty("跳过非目标:" + shortName(room.name));
        } else {
            // 4) 扫描左上角福袋（首次等12秒，已看过的快速读取）
            let bag = waitBagInRoom(room);
            if (bag) {
                lastFoundBagGlobalAt = Date.now();
                let endAt = Date.now() + bag.remainSec * 1000;
                let isNew = (bag.remainSec >= 1) ? syncBag(room, endAt) : false;
                if (!isNew && room.bagState !== "SEEN") {
                    room.bagState = "SEEN";
                    room.lastSeenAt = Date.now();
                }
                if (bag.state === "joined") syncJoinedFromPill(room);

                if (isNew) {
                    log("[" + room.name + "] 发现福袋 " + fmtSec(bag.remainSec));
                }
                // 若未绑定且未验过奖品，开窗验一次；已绑定的鱼竿店直接跳过开窗！
                if (room.prizeOK === null && bag.remainSec > 0) {
                    judgeRoomPrize(room, bag);
                }
            } else {
                room.lastCheckedAt = Date.now();
                if (room.endAt > 0 && Date.now() > room.endAt + 4000 && !room.isJoined) {
                    resetRoomBag(room);
                }
                if (!room.isJoined) {
                    if (room.visitCount >= 2 && room.bagState !== "UNKNOWN") {
                        room.bagState = "NONE";
                        room.noneUntil = Date.now() + 180000;
                    } else {
                        room.bagState = "UNKNOWN";
                    }
                }
                updateFloaty("无福袋:" + shortName(room.name));
            }
        }

        // 5) 若当前房间是目标鱼竿且已经进入停留/压哨阶段（已报名，或剩余时间 <= 压哨窗口+15秒），进入 lockUntilDraw 守候到开奖！
        if (!isBadRoom(room.key) && room.prizeOK === true && room.endAt > 0) {
            let rem = (room.endAt - Date.now()) / 1000;
            if (room.isJoined || (rem > 0 && rem <= joinWindowOf(room) + 15)) {
                lockUntilDraw(room);
                afterDrawSmartAction(room);
                continue;
            }
        }

        // 6) 决策下一站（前往最近急件房间 / 空档期回访未知房 / 继续按方向顺序巡查）
        let dec = chooseNext(room);
        if (dec.action === "GO") {
            log("⚡ 前往最近目标 [" + shortName(dec.room.name) + "] 剩 " + fmtSec(dec.rem));
            if (mode === "fixed" && storage.get("switchMethod", "swipe") === "list") {
                enterFromListByName(dec.room.name);
            } else {
                travelTo(dec.room.name);
            }
            continue;
        }
        if (dec.action === "RESCAN") {
            log("空档回访重扫 [" + shortName(dec.room.name) + "]");
            if (mode === "fixed" && storage.get("switchMethod", "swipe") === "list") {
                enterFromListByName(dec.room.name);
            } else {
                travelTo(dec.room.name);
            }
            continue;
        }
        if (dec.action === "STAY") {
            let rem = dec.rem;
            let urgentLimit = parseInt(storage.get("urgentThresholdSec", 150), 10) || 150;
            if (rem <= urgentLimit) {
                humanLike();
                updateFloaty("守候窗口 " + fmtSec(rem));
                pauseSleep(900);
                continue;
            }
        }

        // 7) 按顺序滑动到下一个房间（1 -> 2 -> 3 -> 2 -> 1）
        if (mode === "fixed" && storage.get("switchMethod", "swipe") === "list") {
            let nextIdx = (Math.max(0, curPos) + 1) % rooms.length;
            enterFromListByName(rooms[nextIdx].name);
            pauseSleep(800);
            continue;
        }

        let before = here;
        let after = slideOne(dir);
        if (!after || sameShop(after, before)) {
            stopCnt++;
            if (stopCnt >= 2) {
                dir = -dir;
                stopCnt = 0;
                log("已到关注流边界，反向巡查");
            }
        } else {
            stopCnt = 0;
            if (mode !== "fixed") {
                syncOrder(after, dir);
                getOrCreateRoom(after, curPos);
            } else {
                let idxF = indexInOrder(after);
                if (idxF !== -1) curPos = idxF;
            }
            if (curPos >= maxN - 1 && dir > 0) dir = -1;
            if (curPos <= 0 && dir < 0) dir = 1;
        }
        pauseSleep(200);
    }

    log("=== 巡查结束 ===");
    updateFloaty("已停止");
}

// ==================== 15. 启动与收尾 ====================

function cleanupAll() {
    isRunning = false;
    isPaused = false;
    try { if (floatWindow) floatWindow.close(); } catch (e) { }
    floatWindow = null;
    dropFrame();
    try { device.cancelKeepingAwake(); } catch (e) { }
}

function stopAll() {
    try { if (workThread && workThread.isAlive()) workThread.interrupt(); } catch (e) { }
    workThread = null;
    cleanupAll();
    log("脚本已停止");
}

function saveUIConfigs() {
    let pMode = "sequential";
    if (ui.modeB.isChecked()) pMode = "fixed";
    else if (ui.modeA.isChecked()) pMode = "dynamic";
    storage.put("patrolMode", pMode);

    storage.put("patrolMaxN", Math.max(1, Math.min(6, parseInt(ui.patrolMaxN.text(), 10) || 3)));
    storage.put("urgentThresholdSec", Math.max(60, Math.min(300, parseInt(ui.urgentThresholdSec.text(), 10) || 150)));
    storage.put("enterWaitSec", Math.max(5, Math.min(30, parseInt(ui.enterWaitSec.text(), 10) || 12)));
    storage.put("newBagWaitSec", Math.max(5, Math.min(40, parseInt(ui.newBagWaitSec.text(), 10) || 14)));
    storage.put("badPrizeSkipMin", Math.max(5, Math.min(180, parseInt(ui.badPrizeSkipMin.text(), 10) || 30)));
    storage.put("maxIdleMin", Math.max(5, Math.min(180, parseInt(ui.maxIdleMin.text(), 10) || 20)));
    storage.put("switchMethod", ui.methodList.isChecked() ? "list" : "swipe");

    let a = parseInt(ui.joinMinSec.text(), 10) || 48;
    let b = parseInt(ui.joinMaxSec.text(), 10) || 59;
    if (a > b) { let t = a; a = b; b = t; }
    storage.put("joinMinSec", Math.max(10, Math.min(120, a)));
    storage.put("joinMaxSec", Math.max(12, Math.min(120, b)));

    storage.put("bindShopPrize", ui.bindShopPrizeToggle.isChecked());
    storage.put("rescanUnknown", ui.rescanToggle.isChecked());
    storage.put("onlyTargetPrize", ui.onlyTargetToggle.isChecked());
    storage.put("prizeWhiteWords", ui.prizeWhiteWords.text().trim());
    storage.put("prizeBlackWords", ui.prizeBlackWords.text().trim());
    storage.put("unknownAsTarget", ui.unknownAsTargetToggle.isChecked());
    storage.put("weakRodAsTarget", ui.weakRodToggle.isChecked());
    storage.put("fanClubMode", ui.fcAuto.isChecked() ? "auto" : "off");
    storage.put("randomLike", ui.randomLikeToggle.isChecked());
    storage.put("autoHome", ui.autoHomeToggle.isChecked());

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
    goodShopMap = {};
    badRoomUntil = {};
    refreshStatUI();
    log("统计与店铺绑定已清零");
    toast("统计与店铺绑定已清零");
});

ui.openLogBtn.on("click", function () {
    if (logPath) {
        try { app.viewFile(logPath); } catch (e) { toast("日志路径: " + logPath); }
    } else {
        toast("尚未生成日志文件");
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
    if (!auto.waitFor()) { toast("未开启无障碍服务"); return; }
    if (!requestScreenCapture()) { toast("截屏权限被拒绝"); return; }

    device.keepScreenDim();
    initOcr();
    refreshStatUI();

    isPaused = false;
    isRunning = true;
    rooms = [];
    order = [];
    curPos = -1;
    curName = "";
    dir = 1;

    initFloaty();
    toast("v18.0 已启动，请切到抖音");
    pauseSleep(1000);

    workThread = threads.start(function () {
        try {
            mainLoop();
        } catch (err) {
            log("运行异常: " + err);
        } finally {
            isRunning = false;
            try { if (floatWindow) floatWindow.close(); } catch (e) { }
            floatWindow = null;
            dropFrame();
            try { device.cancelKeepingAwake(); } catch (e) { }
        }
    });
});

events.on("exit", function () {
    try { if (workThread && workThread.isAlive()) workThread.interrupt(); } catch (e) { }
    try { if (floatWindow) floatWindow.close(); } catch (e) { }
    dropFrame();
    try { device.cancelKeepingAwake(); } catch (e) { }
});

refreshStatUI();