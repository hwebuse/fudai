"ui";

/**
 * ============================================================================
 * 抖音福袋助手 v19.0 · 纯模式 C（顺序上下滑精简定稿版）
 * ============================================================================
 *
 * 完整闭环流程（严格按 1~6 个关注直播间最优时间片调度）：
 *   1. 从「关注 - 正在直播」进入第 1 个直播间（或停在列表页启动自动进第 1 间）；
 *   2. 顺序向下巡查前 X 个直播间（防滑超边界）：
 *      - 实时读取左上角店名、排除“券/红包/满减”图标、2.4 倍微距放大读福袋时间；
 *      - 首次见到某店开一次弹窗验明是否为鱼竿：
 *        · 是鱼竿 → 与店名永久绑定（后续新袋直接读左上角时间，压哨前不再重复开窗）；
 *        · 非鱼竿 → 记入免检库（默认 30 分钟内滑过该房见名 0 秒直接跳过）；
 *   3. 全部 X 间探明后，自动切往【剩余时间最短的鱼竿房】安静驻留（绝不无意义来回乱滑）；
 *   4. 剩余时间进入压哨窗口（如 48~59s）→ 实时扫描福袋最新坐标点开 → 四重定位点「一键发表评论」
 *      → 适配弹窗自动收起并二次核实「任务已完成」→ 锁房等开奖；
 *   5. 开奖后秒关「我知道了」或满减券底部圆圈 X（绝不误按返回键退房），立即执行智能分流：
 *      - 若其他目标房剩余时间 <= 急件阈值（如 1房 剩 60s）→ 标记本房「待强刷」，0 秒直奔 1房；
 *      - 若其他房时间充裕 → 原地双向强刷一次（破除新福袋不显示 Bug），等 14s 记下新袋时间；
 *   6. 空档期自动回访「未知/待强刷」房间并强刷计时，重新比对全队列最短时间，循环往复。
 * ============================================================================
 */

let storage = storages.create("fishing_rod_fudai_v190");

const C = {
    iconY1: 0.100, iconY2: 0.198,
    pillY: 0.138, pillH: 0.044,
    scanXMax: 0.560,
    slotA_L: 0.010, slotA_W: 0.285,
    slotB_L: 0.245, slotB_W: 0.315,
    iconOffsetY: 0.014,

    titleL: 0.130, titleT: 0.036, titleW: 0.340, titleH: 0.036,

    popupTop: 0.440, popupH: 0.540,
    joinBtnY: 0.905,

    swipeTop: 0.785, swipeBottom: 0.210,
    swipeMidX: 0.500, swipeJitterX: 0.028,

    resultTop: 0.180, resultH: 0.640
};

// ==================== 1. 精简纯模式 C 配置界面 ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音福袋助手 v19.0（纯模式C）" textSize="19sp" textColor="#1A1A1A" textStyle="bold" marginBottom="2"/>
            <text text="顺序巡查前 X 间 · 开奖急件优先/无急件强刷新袋 · 店名绑定免验货" textSize="10.5sp" textColor="#0055AA" marginBottom="8"/>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、巡查数量与时间调度" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>

                    <horizontal gravity="center_vertical" bg="#E8F5E9" padding="6 4">
                        <text text="巡查前" textSize="12sp" textColor="#1B5E20"/>
                        <input id="patrolMaxN" inputType="number" text="{{storage.get('patrolMaxN','3')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="个房间 (1~6) | 急件抢先阈值：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="urgentThresholdSec" inputType="number" text="{{storage.get('urgentThresholdSec','130')}}" w="46dp" textSize="13sp" gravity="center"/>
                        <text text="秒" textSize="12sp" textColor="#1B5E20"/>
                    </horizontal>

                    <horizontal gravity="center_vertical" bg="#FFEBEE" padding="6 4" marginTop="4">
                        <text text="压哨报名窗口：" textSize="12sp" textColor="#B71C1C" textStyle="bold"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec','48')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp" textColor="#B71C1C"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec','59')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="秒 (实时找袋秒点)" textSize="11sp" textColor="#B71C1C"/>
                    </horizontal>

                    <horizontal gravity="center_vertical" marginTop="3">
                        <text text="初次进房等袋" textSize="12sp" w="92dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec','12')}}" w="44dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (未出标“未知”空档重扫)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="开奖后等新袋" textSize="12sp" w="92dp"/>
                        <input id="newBagWaitSec" inputType="number" text="{{storage.get('newBagWaitSec','14')}}" w="44dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (无急件时先强刷1次再等)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="非目标免检" textSize="12sp" w="92dp"/>
                        <input id="badPrizeSkipMin" inputType="number" text="{{storage.get('badPrizeSkipMin','30')}}" w="44dp" textSize="12sp" gravity="center"/>
                        <text text="分钟 | 无袋超时：" textSize="11sp" textColor="#666666"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin','20')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="分" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <text text="OCR 识别插件（失败自动回退 ML Kit）：" textSize="11sp" textColor="#0055AA" marginTop="4"/>
                    <radiogroup id="ocrGroup" orientation="horizontal">
                        <radio id="ocrMlkit" text="ML Kit(推荐最稳)" checked="{{storage.get('ocrMode','mlkit') === 'mlkit'}}" textSize="11sp"/>
                        <radio id="ocrRapid" text="Rapid OCR" checked="{{storage.get('ocrMode','mlkit') === 'rapid'}}" textSize="11sp"/>
                        <radio id="ocrPaddle" text="Paddle OCR" checked="{{storage.get('ocrMode','mlkit') === 'paddle'}}" textSize="11sp"/>
                    </radiogroup>

                    <Switch id="bindShopPrizeToggle" text="目标礼品与店名绑定（验过一次鱼竿后，该店新袋只读左上角时间，不重复开窗）" checked="{{storage.get('bindShopPrize', true)}}" textSize="12sp" textColor="#0055AA" textStyle="bold" marginTop="3"/>
                    <Switch id="rescanToggle" text="空档期自动回访并强刷“未知/待强刷”房间" checked="{{storage.get('rescanUnknown', true)}}" textSize="12sp"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、奖品过滤（只认鱼竿）与互动" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="onlyTargetToggle" text="开启奖品过滤（非鱼竿不报名且见名 0 秒滑过）" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp"/>
                    <horizontal gravity="center_vertical">
                        <text text="必含词" textSize="12sp" w="58dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords','钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除词" textSize="12sp" w="58dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords','竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <Switch id="unknownAsTargetToggle" text="读不出奖品（纯图片）时按“目标”处理" checked="{{storage.get('unknownAsTarget', true)}}" textSize="12sp"/>
                    <Switch id="weakRodToggle" text="剔除配件后含单个“竿/杆”字也算目标" checked="{{storage.get('weakRodAsTarget', true)}}" textSize="12sp"/>

                    <radiogroup id="fanClubGroup" orientation="horizontal" marginTop="3">
                        <radio id="fcOff" text="需加粉丝团：跳过(不花钱)" checked="{{storage.get('fanClubMode','off') === 'off'}}" textSize="11sp"/>
                        <radio id="fcAuto" text="需加粉丝团：自动加入(1抖币)" checked="{{storage.get('fanClubMode','off') === 'auto'}}" textSize="11sp"/>
                    </radiogroup>
                    <Switch id="randomLikeToggle" text="等待时偶尔拟人点赞（压哨前 15 秒自动静默防延迟）" checked="{{storage.get('randomLike', true)}}" textSize="12sp"/>
                    <Switch id="autoHomeToggle" text="超时无目标时退回桌面" checked="{{storage.get('autoHome', false)}}" textSize="12sp"/>
                </vertical>
            </card>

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
                <button id="startBtn" text="保存并启动 v19.0" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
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

let rooms = [];          // 房间对象池（按店名 key 去重）
let order = [];          // 关注流物理顺序（最多关注前 patrolMaxN 间）
let curPos = -1;
let curName = "";
let dir = 1;

let goodShopMap = {};    // 已绑定目标鱼竿店 key -> true
let badRoomUntil = {};   // 非目标礼品店 key -> 过期时间戳

let lastFoundBagGlobalAt = 0;
let lastLikeAt = 0;
let lastBurstX = -1, lastBurstY = -1, lastBurstZone = -1;
let logPath = "";

// ==================== 3. 日志与统计 ====================

function pad2(n) { return (n < 10 ? "0" : "") + n; }

function todayStr() {
    let d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
}

function initLogFile() {
    try {
        files.ensureDir("/sdcard/DouyinFudai/");
        logPath = "/sdcard/DouyinFudai/log_" + todayStr() + ".log";
        files.append(logPath, "\n===== " + new Date().toTimeString().slice(0, 8) + " 启动 v19.0 =====\n");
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
    if (room.countedBagKey === room.bagKey) return false;
    room.countedBagKey = room.bagKey;
    let n = (parseInt(storage.get("joinCount", 0), 10) || 0) + 1;
    storage.put("joinCount", n);
    refreshStatUI();
    log("✅ 报名成功 [" + room.name + "] " + why + "（累计 " + n + "）");
    return true;
}

// ==================== 4. 暂停、安全点击与滑动 ====================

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
    let mo = Math.min(3, o);
    let dx = (random(0, 1) === 0 ? 1 : -1) * random(mo, o);
    let dy = (random(0, 1) === 0 ? 1 : -1) * random(mo, o);
    let tx = Math.max(8, Math.min(W - 8, Math.floor(x + dx)));
    let ty = Math.max(8, Math.min(H - 8, Math.floor(y + dy)));

    let nearFw = !!floatWindow && (tx > W * 0.54 && ty > H * 0.14 && ty < H * 0.65);
    if (nearFw) { try { floatWindow.setTouchable(false); } catch (e) { } sleep(45); }

    try { press(tx, ty, random(40, 78)); } catch (e) { }
    dropFrame();

    if (nearFw) { sleep(45); try { floatWindow.setTouchable(true); } catch (e) { } }
    pauseSleep(fast ? random(450, 700) : random(800, 1250));
}

function swipeOne(dirn, strong) {
    let sx = Math.floor(W * C.swipeMidX) + random(-Math.floor(W * C.swipeJitterX), Math.floor(W * C.swipeJitterX));
    let ex = sx + random(-18, 18);
    let y1, y2;
    let hi = strong ? 0.83 : C.swipeTop;
    let lo = strong ? 0.17 : C.swipeBottom;
    if (dirn > 0) { y1 = Math.floor(H * hi); y2 = Math.floor(H * lo); }
    else { y1 = Math.floor(H * lo); y2 = Math.floor(H * hi); }
    try { swipe(sx, y1, ex, y2, strong ? 480 : random(320, 420)); } catch (e) { }
}

// ==================== 5. 截屏帧复用 + 多引擎回退 OCR ====================

let _frame = null;
let _frameAt = 0;

function getFrame(maxAge) {
    let age = maxAge || 550;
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

let preferredOcrMode = "mlkit";

function initOcr() {
    preferredOcrMode = storage.get("ocrMode", "mlkit");
    try {
        if (typeof ocr !== "undefined") {
            ocr.mode = preferredOcrMode;
            log("OCR 主引擎: " + preferredOcrMode);
            return true;
        }
    } catch (e) {
        preferredOcrMode = "mlkit";
        try { ocr.mode = "mlkit"; } catch (err) { }
    }
    return false;
}

function detectRaw(img) {
    let raw = null;
    try {
        if (typeof ocr !== "undefined") {
            if (preferredOcrMode === "mlkit" && ocr.mlkit && typeof ocr.mlkit.detect === "function") {
                raw = ocr.mlkit.detect(img);
            } else if (preferredOcrMode === "rapid" && ocr.rapid && typeof ocr.rapid.detect === "function") {
                raw = ocr.rapid.detect(img);
            } else if (preferredOcrMode === "paddle" && ocr.paddle && typeof ocr.paddle.detect === "function") {
                raw = ocr.paddle.detect(img);
            } else if (typeof ocr.detect === "function") {
                ocr.mode = preferredOcrMode;
                raw = ocr.detect(img);
            }
        }
    } catch (e) { }

    // 若首选插件返回空，自动用 ML Kit 回退兜底
    if ((!raw || !raw.length) && preferredOcrMode !== "mlkit") {
        try {
            if (typeof ocr !== "undefined" && ocr.mlkit && typeof ocr.mlkit.detect === "function") {
                raw = ocr.mlkit.detect(img);
            }
        } catch (e) { }
    }
    return raw;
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
            let txt = (typeof it === "string") ? it : (it.text || it.label || it.words || "");
            if (!txt) continue;
            let cx = Math.floor(Wd / 2), cy = Math.floor(Hd / 2);
            let b = it.bounds || it.rect || it.box || null;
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

// ==================== 6. 文本解析（防“福”字粘连 & 店名纠偏） ====================

function fmtSec(sec) {
    let s = Math.max(0, Math.round(sec));
    return pad2(Math.floor(s / 60)) + ":" + pad2(s % 60);
}

function parseSec(txt) {
    if (!txt) return 0;
    let s = String(txt)
        .replace(/[Oo〇○Qd]/g, "0")
        .replace(/[lI|!]/g, "1")
        .replace(/：/g, ":")
        .replace(/\s+/g, "");

    if (/\d+\/\d+/.test(s) && s.indexOf(":") === -1) return 0;

    let m = s.match(/(\d{1,2}):(\d{2})/);
    if (m) {
        let mmStr = m[1];
        let mm = parseInt(mmStr, 10), ss = parseInt(m[2], 10);
        // 剥离“福”字笔画粘连在分钟十位造成的误读（如 703:16 -> 03:16）
        if (mm > 15 && mmStr.length === 2) mm = parseInt(mmStr.slice(1), 10);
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
    t = t.replace(/抖音商城双11|抖音商城|抖音旗舰|关注的店|互关|已关注|加关注|正在直播|正在直|直播中|口碑分|月涨粉|万人搜过|店铺回购|好评率|好评|户外装备推荐榜|户外装备榜/g, "");
    t = t.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "");
    t = t.replace(/^[A-Za-z0-9](?=[\u4e00-\u9fa5])/, "");
    t = t.replace(/([\u4e00-\u9fa5])\1+/g, "$1");
    let m = t.match(/^(.*?(?:旗舰店|专卖店|专营店|官方店|渔具店|钓具店|户外店|小店))/);
    if (m && m[1].length >= 3) return m[1];
    let m2 = t.match(/^(.*?(?:旗舰|专卖|专营))/);
    if (m2 && m2[1].length >= 2) return m2[1] + "店";
    let m3 = t.match(/^([\u4e00-\u9fa5A-Za-z]{2,6}(?:官方|户外))/);
    if (m3) return m3[1] + "旗舰店";
    return t.slice(0, 10);
}

function coreKey(s) {
    let t = String(s || "").replace(/(旗舰店|专卖店|专营店|官方店|渔具店|钓具店|户外店|直播间)/g, "");
    return t.replace(/\s+/g, "").slice(0, 4);
}

function sameShop(a, b) {
    let ca = cleanName(a), cb = cleanName(b);
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    if ((ca.indexOf("户外") !== -1) !== (cb.indexOf("户外") !== -1)) return false;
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
    return c.length > 6 ? c.slice(0, 6) : c;
}

// ==================== 7. 左上角福袋识别（严格排除“券”坐标 + 放大图色彩） ====================

const STRUCT_KWS = ["一键发表评论", "后开奖", "立即参与", "去完成", "任务已完成",
    "请勿离开直播间", "福袋奖品", "超级福袋"];

function isCouponX(room, x) {
    if (!room || !room.couponXs) return false;
    for (let i = 0; i < room.couponXs.length; i++) {
        if (Math.abs(room.couponXs[i] - x) < W * 0.048) return true;
    }
    return false;
}

function memoCouponX(room, x) {
    if (!room) return;
    if (!room.couponXs) room.couponXs = [];
    room.couponXs.push(x);
    if (room.couponXs.length > 6) room.couponXs.shift();
}

function inZones(x, zones) {
    if (!zones) return false;
    for (let i = 0; i < zones.length; i++) {
        if (x >= zones[i].l && x <= zones[i].r) return true;
    }
    return false;
}

function findFudai(room, light, minX) {
    let lo = minX || 0;
    let y1 = Math.floor(H * C.iconY1);
    let y2 = Math.floor(H * C.iconY2);
    let xMax = Math.floor(W * C.scanXMax);
    let couponZones = [];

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
        let b = node.bounds();
        let cx = b.centerX();
        if (txt && !isCouponTag(txt) && !isCouponX(room, cx)) {
            let sec = parseSec(txt);
            if (sec >= 1) {
                return {
                    x: cx, y: b.centerY() - Math.floor(H * C.iconOffsetY),
                    remainSec: sec, tag: txt, state: tagStateOf(txt), src: "node"
                };
            }
        }
    }

    // 2) 胶囊窄带 2.4 倍微距 OCR（覆盖 1~4 号位置，剥离“3重补贴/双11倒计时”大字干扰）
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
            if (isCouponTag(it.text)) {
                couponZones.push({ l: it.x - Math.floor(W * 0.042), r: it.x + Math.floor(W * 0.042) });
                continue;
            }
            if (isCouponX(room, it.x) || inZones(it.x, couponZones)) continue;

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

    // 3) 常规高度带 OCR（同时收集左侧橙色“券”字禁点区）
    let items3 = ocrRegion(Math.max(0, lo), y1, Math.min(W, xMax - lo), y2 - y1, 1.0);
    for (let i = 0; i < items3.length; i++) {
        let it = items3[i];
        if (isCouponTag(it.text) && it.x < W * 0.30) {
            couponZones.push({ l: it.x - Math.floor(W * 0.042), r: it.x + Math.floor(W * 0.042) });
        }
    }
    for (let i = 0; i < items3.length; i++) {
        let it = items3[i];
        if (it.x < lo || isCouponTag(it.text) || isCouponX(room, it.x) || inZones(it.x, couponZones)) continue;
        let sec = parseSec(it.raw || it.text);
        if (sec >= 1) {
            return { x: it.x, y: it.y - Math.floor(H * C.iconOffsetY), remainSec: sec, tag: it.text, state: tagStateOf(it.text), src: "band" };
        }
        let st = tagStateOf(it.text);
        if (st) return { x: it.x, y: it.y - Math.floor(H * C.iconOffsetY), remainSec: 0, tag: it.text, state: st, src: "bandTag" };
    }

    // 4) 粉紫色福袋图标找色（跳过券禁区与本房已拉黑券坐标）
    return findFudaiByColor(room, lo, couponZones);
}

function findFudaiByColor(room, minX, couponZones) {
    try {
        let frame = getFrame();
        if (!frame) return null;
        let startX = Math.max(Math.floor(W * 0.02), minX || 0);
        let regY = Math.floor(H * 0.115);
        let regW = Math.floor(W * 0.52) - startX;
        let regH = Math.floor(H * 0.058);
        if (regW <= 20) return null;

        let tpls = [
            { first: "#EE60C2", offsets: [[6, 3, "#F664BC"], [-4, -8, "#B49CF8"], [2, -3, "#FFEFF8"]], th: 36 },
            { first: "#F264C3", offsets: [[6, 4, "#EB58B8"], [-5, 6, "#F778CE"], [0, -6, "#FF9CE0"]], th: 36 },
            { first: "#F788D8", offsets: [[5, 4, "#EE6AC8"], [-4, 5, "#FCA2E4"], [0, -5, "#FFB8EC"]], th: 36 }
        ];
        for (let i = 0; i < tpls.length; i++) {
            let pt = images.findMultiColors(frame, tpls[i].first, tpls[i].offsets, {
                region: [startX, regY, regW, regH], threshold: tpls[i].th
            });
            if (pt && !isCouponX(room, pt.x) && !inZones(pt.x, couponZones)) {
                return { x: pt.x, y: pt.y + 6, remainSec: 0, tag: "粉紫图标", state: "", src: "color" };
            }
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
    return ok > 0 && dark >= Math.floor(ok * 0.85);
}

// ==================== 8. 弹窗读取 / 实时找袋开窗 / 报名与自动收起核验 ====================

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
    return String(t || "").replace(/超级福袋|福袋奖品|福袋|奖品|恭喜|获得/g, "");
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
    return (pillSec && pillSec > 0) ? pillSec : 0;
}

function readPopupDetail(pillSec) {
    let top = Math.floor(H * C.popupTop);
    let hh = Math.floor(H * C.popupH);
    let items = ocrRegion(0, top, W, hh, 1.0);
    let full = "", prizeAll = "", joinBtn = null, structHit = 0;
    for (let i = 0; i < items.length; i++) {
        let it = items[i], t = it.text;
        full += t + " ";
        if (t.indexOf("一键发表") !== -1 || t.indexOf("发表评论") !== -1 || t.indexOf("一键发") !== -1) {
            if (!joinBtn) joinBtn = it;
        }
        if (!isTaskLine(t)) {
            let s = stripTitle(t);
            if (s) prizeAll += s + " ";
        }
    }
    for (let k = 0; k < STRUCT_KWS.length; k++) if (full.indexOf(STRUCT_KWS[k]) !== -1) structHit++;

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
        items: items, full: full, prizeText: prizeAll.trim(),
        minSec: pickPopupCountdown(items, pillSec),
        isFudai: isF, joinBtn: joinBtn, joined: joinedFlag,
        fanClubBtn: (full.indexOf("加入粉丝团") !== -1 || full.indexOf("加入购物粉丝团") !== -1),
        hasCommentBtn: (full.indexOf("一键发表评论") !== -1 || full.indexOf("发表评论") !== -1 || joinBtn !== null)
    };
}

function isCouponPopup(s) {
    if (!s) return false;
    if (s.indexOf("福袋") !== -1 || s.indexOf("后开奖") !== -1) return false;
    let kws = ["满减", "立即使用", "开心收下", "去使用", "优惠券", "领券", "消费券", "店铺券", "红包", "翻卡", "券后", "元券", "立减", "购物金"];
    for (let i = 0; i < kws.length; i++) if (s.indexOf(kws[i]) !== -1) return true;
    if (/满\d+减\d+/.test(s)) return true;
    return false;
}

function closePopup() {
    safeClick(Math.floor(W * 0.45), Math.floor(H * 0.23), 10, true);
    pauseSleep(260);
    let d = readPopupDetail(0);
    if (d.isFudai || isCouponPopup(d.full)) {
        safeClick(Math.floor(W * 0.45), Math.floor(H * 0.19), 10, true);
        pauseSleep(260);
    }
    return true;
}

function ensurePopupOpen(room, bag) {
    let d0 = readPopupDetail(bag ? bag.remainSec : 0);
    if (d0.isFudai) return "OK";

    // 永远实时重新找一次福袋最新位置，彻底杜绝因“券”增减导致点空旧坐标
    dropFrame();
    let freshBag = findFudai(room, false, 0);
    let cand = freshBag || ((bag && bag.x > 0) ? bag : null);
    if (!cand) return "NO_ICON";

    let offs = [[0, 0], [0, -Math.floor(H * 0.015)], [0, Math.floor(H * 0.015)], [Math.floor(W * 0.012), 0]];
    for (let oi = 0; oi < offs.length; oi++) {
        waitIfPaused();
        safeClick(cand.x + offs[oi][0], cand.y + offs[oi][1], 5, true);
        pauseSleep(random(680, 900));
        let d = readPopupDetail(cand.remainSec || 0);
        if (d.isFudai) return "OK";
        if (isCouponPopup(d.full)) {
            log("误触券弹窗，立即关窗并拉黑坐标 X=" + cand.x);
            memoCouponX(room, cand.x);
            closePopup();
            return "COUPON";
        }
        if (isLoadingScreen()) pauseSleep(900);
    }
    return "NO_POPUP";
}

function findJoinButtonByBand() {
    let f = getFrame(300);
    if (!f) return null;
    let y1 = Math.floor(H * 0.820), y2 = Math.floor(H * 0.965);
    let xs = [0.28, 0.38, 0.48, 0.58, 0.68];
    let bestY = -1, bestCnt = 0;
    let step = Math.max(3, Math.floor(H * 0.0035));
    for (let y = y1; y <= y2; y += step) {
        let cnt = 0;
        for (let i = 0; i < xs.length; i++) {
            let c = 0;
            try { c = f.pixel(Math.floor(W * xs[i]), y); } catch (e) { continue; }
            if (colors.red(c) > 170 && colors.green(c) < 140 && colors.blue(c) > 80 && colors.blue(c) < 225) cnt++;
        }
        if (cnt > bestCnt) { bestCnt = cnt; bestY = y; }
    }
    return (bestCnt >= 3 && bestY > 0) ? { x: Math.floor(W * 0.5), y: bestY } : null;
}

function clickJoinButton(d) {
    let node = null;
    try {
        node = textContains("一键发表评论").findOne(50) || descContains("一键发表评论").findOne(50);
        if (!node) node = textContains("一键评论").findOne(30);
    } catch (e) { }
    if (node) {
        let b = node.bounds();
        log("点击[一键发表评论]（节点）");
        safeClick(b.centerX(), b.centerY(), 5, true);
        return true;
    }
    if (d && d.joinBtn) {
        log("点击[一键发表评论]（OCR）");
        safeClick(d.joinBtn.x, d.joinBtn.y, 5, true);
        return true;
    }
    let band = findJoinButtonByBand();
    if (band) {
        log("点击[一键发表评论]（色带 Y=" + band.y + "）");
        safeClick(band.x, band.y, 5, true);
        return true;
    }
    log("点击[一键发表评论]（固定中心兜底）");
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

/**
 * 适配抖音“点完一键发表评论后自动收起弹窗”的精准回读校验：
 * 1. 若弹窗仍开着且显示“任务已完成/请勿离开直播间” → 确认成功并关窗；
 * 2. 若弹窗已自动收起 → 先看左上角是否已变“已参与”；若左上角刚好在显示数字，主动重开弹窗核实 1 次再关窗！
 */
function verifyJoinedAfterClick(room, bag) {
    dropFrame();
    let d = readPopupDetail(bag ? bag.remainSec : 0);
    if (d.isFudai) {
        if (d.joined) {
            closePopup();
            return true;
        }
        return false;
    }

    // 弹窗已自动收起：先看左上角挂件状态
    let b = findFudai(room, false, 0);
    if (b && b.state === "joined") return true;

    // 左上角刚好显示倒计时数字，主动点开一次确认“任务已完成”
    if (ensurePopupOpen(room, b || bag) === "OK") {
        let d2 = readPopupDetail(b ? b.remainSec : 0);
        if (d2.joined) {
            closePopup();
            return true;
        }
        closePopup();
    }
    return false;
}

function joinFlow(room, bag) {
    room.flowCount = (room.flowCount || 0) + 1;
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("▶ 压哨报名 [" + room.name + "] 剩余 " + fmtSec(rem));

    for (let attempt = 1; attempt <= 3; attempt++) {
        waitIfPaused();

        let opened = ensurePopupOpen(room, bag);
        if (opened === "COUPON") continue;
        if (opened !== "OK") {
            log("第 " + attempt + " 次开窗未成功(" + opened + ")，重试");
            pauseSleep(300);
            continue;
        }

        let d = readPopupDetail(bag ? bag.remainSec : 0);
        if (!d.isFudai) { closePopup(); continue; }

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
            countJoinOnce(room, "弹窗已显示任务完成");
            closePopup();
            return true;
        }

        if (room.prizeOK === null && storage.get("onlyTargetPrize", true)) {
            let j2 = judgePrize(d.prizeText || d.full);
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
                    countJoinOnce(room, "加团后回读确认");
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
        pauseSleep(random(1300, 1800));

        if (verifyJoinedAfterClick(room, bag)) {
            room.isJoined = true;
            room.joinedAt = Date.now();
            bindGoodShop(room);
            countJoinOnce(room, "回读校验通过");
            return true;
        }
        log("第 " + attempt + " 次回读未确认，重试");
        pauseSleep(400);
    }

    log("⚠ [" + room.name + "] 本轮报名未通过校验，稍后重试");
    return false;
}

// ==================== 9. 奖品过滤与店名永久绑定 ====================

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
    let s = String(t || "").replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 65248);
    });
    return s.replace(/[杆笮竽筀]/g, "竿")
        .replace(/[：:，,。.、;；!！?？\-—_~·|\\/()（）\[\]【】"'“”‘’<>]/g, "")
        .replace(/\s+/g, "");
}

function judgePrize(prizeText) {
    let raw = String(prizeText || "");
    let s = normalizePrize(raw);
    let res = { target: false, reason: "", hit: "", text: raw };

    if (s.length < 1) {
        if (storage.get("unknownAsTarget", true)) { res.target = true; res.reason = "未读到奖品→按目标"; }
        else res.reason = "未读到奖品→跳过";
        return res;
    }

    let blacks = PRIZE_BLACK_BASE.slice();
    let extraB = String(storage.get("prizeBlackWords", "") || "").split(/[,，]/);
    for (let i = 0; i < extraB.length; i++) {
        let e = normalizePrize(extraB[i]);
        if (e.length >= 1) blacks.push(e);
    }

    // 结尾词为配件直接判死（如“鱼竿支架”、“汉鼎竿包”）
    let tailAcc = "";
    for (let i = 0; i < blacks.length; i++) {
        let b = blacks[i];
        if (b && s.length >= b.length && s.slice(s.length - b.length) === b && b.length > tailAcc.length) {
            tailAcc = b;
        }
    }
    if (tailAcc) { res.reason = "结尾是配件[" + tailAcc + "]"; return res; }

    let cleaned = s;
    for (let i = 0; i < blacks.length; i++) {
        if (blacks[i] && cleaned.indexOf(blacks[i]) !== -1) cleaned = cleaned.split(blacks[i]).join("|");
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
        if (!seg) continue;
        for (let k = 0; k < PRIZE_STRONG.length; k++) {
            if (seg.indexOf(PRIZE_STRONG[k]) !== -1) { res.target = true; res.reason = "命中[" + PRIZE_STRONG[k] + "]"; return res; }
        }
        for (let k = 0; k < whites.length; k++) {
            if (seg.indexOf(whites[k]) !== -1) { res.target = true; res.reason = "命中[" + whites[k] + "]"; return res; }
        }
        let m = seg.match(PRIZE_RE);
        if (m) { res.target = true; res.reason = "命中[" + m[0] + "]"; return res; }
    }

    if (storage.get("weakRodAsTarget", true)) {
        for (let i = 0; i < segs.length; i++) {
            if (segs[i] && segs[i].indexOf("竿") !== -1) { res.target = true; res.reason = "弱命中[竿]"; return res; }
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
    log("[" + room.name + "] 记入非目标免检 " + min + " 分钟");
}

// ==================== 10. 房间状态与五级确定性调度器 ====================

function newRoom(name, pos) {
    let nm = cleanName(name) || name;
    let r = {
        name: nm,
        key: roomKey(nm),
        pos: pos,
        bagKey: "",
        endAt: 0,
        joinTargetSec: 0,
        prizeOK: null,
        prizeText: "",
        isBoundGoodShop: false,
        bagState: "UNKNOWN",      // UNKNOWN / SEEN / NONE
        needsForceRefresh: false, // 刚开奖跳走未强刷的房间标记，回访时优先强刷！
        noneUntil: 0,
        isJoined: false,
        joinedAt: 0,
        countedBagKey: "",
        winBagKey: "",
        needFanClub: false,
        flowCount: 0,
        lastJoinAttemptAt: 0,
        couponXs: [],
        visitCount: 0,
        lastCheckedAt: 0,
        lastSeenAt: 0
    };
    if (isGoodShopBound(r)) r.prizeOK = true;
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

function removeRoomFromQueue(name) {
    let idx = indexInOrder(name);
    if (idx !== -1) order.splice(idx, 1);
    for (let i = rooms.length - 1; i >= 0; i--) {
        if (sameShop(rooms[i].name, name)) rooms.splice(i, 1);
    }
    if (curPos >= order.length) curPos = Math.max(0, order.length - 1);
}

function syncOrder(seen, d, maxN) {
    if (!seen) return;
    d = d || 1;
    if (order.length === 0) { order.push(seen); curPos = 0; curName = seen; return; }
    if (curPos >= 0 && curPos < order.length && sameShop(seen, order[curPos])) {
        order[curPos] = seen; curName = seen; return;
    }
    let idx = indexInOrder(seen);
    if (idx !== -1) {
        if (curPos >= 0) {
            if (idx > curPos + 1) order.splice(curPos + 1, idx - curPos - 1);
            else if (idx < curPos - 1) order.splice(idx + 1, curPos - idx - 1);
        }
        curPos = indexInOrder(seen);
        curName = seen;
        return;
    }
    if (curPos < 0) {
        if (order.length < maxN) order.push(seen);
        curPos = order.length - 1;
        curName = seen;
        return;
    }
    if (d > 0) {
        let at = curPos + 1;
        if (at < order.length) {
            log("位置 " + (at + 1) + " 变更: " + order[at] + " → " + seen);
            order[at] = seen;
            curPos = at;
        } else if (order.length < maxN) {
            order.push(seen);
            curPos = order.length - 1;
        }
    } else {
        if (curPos === 0 && order.length >= maxN) {
            order[0] = seen;
        } else {
            order.splice(curPos, 0, seen);
            if (order.length > maxN) order.pop();
        }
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

function syncBag(room, endAt) {
    let now = Date.now();
    if (!endAt || endAt <= now) return false;

    if (room.endAt > 0 && room.endAt > now - 20000) {
        let diffSec = (endAt - room.endAt) / 1000;
        if (diffSec <= 10 && diffSec >= -60) {
            room.endAt = endAt;
            room.lastSeenAt = now;
            room.bagState = "SEEN";
            room.needsForceRefresh = false;
            if (isGoodShopBound(room)) room.prizeOK = true;
            return false;
        }
        if (diffSec > 10 && diffSec <= 120) return false; // 过滤“福”字粘连跳变
    }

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
    room.needsForceRefresh = false;
    room.lastSeenAt = now;
    joinWindowOf(room);
    return true;
}

function resetRoomBag(room, markNeedRefresh) {
    room.bagKey = "";
    room.endAt = 0;
    room.joinTargetSec = 0;
    room.prizeOK = isGoodShopBound(room) ? true : null;
    room.prizeText = isGoodShopBound(room) ? "已绑定鱼竿店" : "";
    room.isJoined = false;
    room.joinedAt = 0;
    room.flowCount = 0;
    room.bagState = "UNKNOWN";
    room.needsForceRefresh = !!markNeedRefresh;
}

function judgeRoomPrize(room, bag) {
    if (isGoodShopBound(room)) { room.prizeOK = true; return true; }
    if (room.prizeOK !== null) return room.prizeOK;
    if (!storage.get("onlyTargetPrize", true)) { room.prizeOK = true; return true; }

    let opened = ensurePopupOpen(room, bag);
    if (opened !== "OK") {
        room.prizeOK = storage.get("unknownAsTarget", true);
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

    let j = judgePrize(d.prizeText || d.full);
    room.prizeOK = j.target;
    room.prizeText = (d.prizeText || "").slice(0, 24);
    log("[" + room.name + "] 奖品判定 " + (j.target ? "✅鱼竿" : "❌非目标") + " | " + j.reason + " | " + room.prizeText);
    if (j.target) bindGoodShop(room);
    else markBadRoom(room);
    closePopup();
    return room.prizeOK;
}

function travelCostSec(target) {
    let ti = indexInOrder(target.name);
    let steps = (ti !== -1 && curPos !== -1) ? Math.abs(ti - curPos) : 2;
    return steps * 1.5 + 3.0;
}

function findUrgentOtherRoom(excludeRoom) {
    let now = Date.now();
    let urgentLimit = parseInt(storage.get("urgentThresholdSec", 130), 10) || 130;
    let best = null, minRem = 9999;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r) continue;
        if (excludeRoom && sameShop(r.name, excludeRoom.name)) continue;
        if (isBadRoom(r.key) || r.isJoined || r.prizeOK !== true) continue;
        if (r.endAt > now + 10000) {
            let rem = (r.endAt - now) / 1000;
            if (rem <= urgentLimit && rem < minRem) {
                minRem = rem;
                best = { room: r, rem: rem };
            }
        }
    }
    return best;
}

function pickRescanRoom(cur) {
    let now = Date.now();
    let best = null, bestScore = -1e9;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r || (cur && sameShop(r.name, cur.name))) continue;
        if (isBadRoom(r.key)) continue;
        if (r.endAt > now && r.prizeOK === true) continue;
        if (r.bagState === "NONE" && r.noneUntil > now) continue;

        let isUnknown = (r.bagState === "UNKNOWN");
        let stale = now - (r.lastCheckedAt || 0);
        if (!isUnknown && stale < 60000) continue;

        let dist = (curPos !== -1) ? Math.abs(i - curPos) : 1;
        let score = (r.needsForceRefresh ? 2000 : 0) + (isUnknown ? 1000 : 0) + stale / 1000 - dist * 20;
        if (score > bestScore) { bestScore = score; best = r; }
    }
    return best;
}

/**
 * 【五级确定性调度器（彻底解决空滑 & 完美实现 1房4m / 2房8m / 3房3m 闭环）】
 * 1. 急件优先：任何已知鱼竿房剩余 <= urgentThresholdSec → 本房 LOCK，他房 GO！
 * 2. 首次探完前 X 间：order.length < maxN 且最短房还充裕 → EXPLORE！
 * 3. 空档回访未知房：存在 UNKNOWN / 待强刷房间，且最短房剩余时间 > 报名点 + 往返重扫耗时(35s) → RESCAN！
 * 4. 全知态最优驻留：所有 X 间均已探明 → 最短鱼竿房在本房就 STAY 静守，在他房就 GO 过去守（绝不来回乱滑！）
 */
function chooseNext(cur, maxN) {
    let now = Date.now();
    let urgentLimit = parseInt(storage.get("urgentThresholdSec", 130), 10) || 130;
    let joinMax = parseInt(storage.get("joinMaxSec", 59), 10) || 59;

    // 收集所有已知且有效的目标鱼竿房，按剩余时间升序排列
    let knownTargets = [];
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r || isBadRoom(r.key) || r.isJoined || r.prizeOK !== true) continue;
        if ((r.flowCount || 0) >= 3) continue;
        if (r.endAt > now + 8000) {
            let rem = (r.endAt - now) / 1000;
            let cost = travelCostSec(r);
            if (sameShop(r.name, cur.name) || (rem - cost >= 12)) {
                knownTargets.push({ room: r, rem: rem, cost: cost });
            }
        }
    }
    knownTargets.sort(function (a, b) { return a.rem - b.rem; });
    let shortest = knownTargets.length > 0 ? knownTargets[0] : null;

    // Priority 1: 急件优先（最短房已进入急件抢先阈值）
    if (shortest && shortest.rem <= urgentLimit) {
        if (sameShop(shortest.room.name, cur.name)) {
            return { action: "LOCK", room: shortest.room, rem: shortest.rem };
        }
        return { action: "GO", room: shortest.room, rem: shortest.rem };
    }

    // Priority 2: 还没探满前 X 间，且距离最短房还有充裕时间（> joinMax + 35s）→ 继续顺序向下探索
    if (order.length < maxN) {
        if (!shortest || shortest.rem > joinMax + 35) {
            return { action: "EXPLORE", room: null, rem: shortest ? shortest.rem : 0 };
        }
    }

    // Priority 3: 存在 UNKNOWN / 待强刷房间，且距离最短房有足够往返重扫时间（> joinMax + 42s）→ 去重扫它！
    if (storage.get("rescanUnknown", true)) {
        let rescanTarget = pickRescanRoom(cur);
        if (rescanTarget && (!shortest || shortest.rem > joinMax + 42)) {
            return { action: "RESCAN", room: rescanTarget, rem: shortest ? shortest.rem : 0 };
        }
    }

    // Priority 4: 全部 X 间均已探明（或已接近最短房不适合外出）→ 直接驻留在最短房！
    if (shortest) {
        if (sameShop(shortest.room.name, cur.name)) {
            return { action: "STAY", room: shortest.room, rem: shortest.rem };
        }
        return { action: "GO", room: shortest.room, rem: shortest.rem };
    }

    // Priority 5: 当前队列全部无福袋 → 继续顺序巡查
    return { action: "EXPLORE", room: null, rem: 0 };
}

// ==================== 11. 页面识别与防超界滑动导航 ====================

function isLiveList() {
    try {
        if (textContains("正在直播").boundsInside(0, 0, W, Math.floor(H * 0.16)).findOne(40)) return true;
    } catch (e) { }
    let items = ocrRegion(Math.floor(W * 0.28), Math.floor(H * 0.028), Math.floor(W * 0.44), Math.floor(H * 0.062), 1.0);
    for (let i = 0; i < items.length; i++) if (items[i].text.indexOf("正在直播") !== -1) return true;
    return false;
}

function isStreamClosed() {
    let items = ocrRegion(Math.floor(W * 0.22), Math.floor(H * 0.36), Math.floor(W * 0.56), Math.floor(H * 0.24), 1.0);
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text;
        if (t.indexOf("直播已结束") !== -1 || t.indexOf("已下播") !== -1) return true;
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

function enterFirstRoomFromList() {
    let pts = [[0.25, 0.32], [0.75, 0.32], [0.25, 0.55]];
    for (let i = 0; i < pts.length; i++) {
        safeClick(Math.floor(W * pts[i][0]), Math.floor(H * pts[i][1]), 8, true);
        pauseSleep(1200);
        if (!isLiveList()) return true;
    }
    return false;
}

function isFudaiPopupOpenFast() {
    let top = Math.floor(H * C.popupTop);
    let items = ocrRegion(0, top, W, Math.floor(H * C.popupH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    let hit = 0;
    for (let k = 0; k < STRUCT_KWS.length; k++) if (full.indexOf(STRUCT_KWS[k]) !== -1) hit++;
    return hit >= 2;
}

function slideOne(dirn, strong) {
    waitIfPaused();
    if (isFudaiPopupOpenFast()) closePopup();
    swipeOne(dirn, strong);
    dropFrame();
    pauseSleep(random(680, 950));
    let name = readTitle();
    if (!name) {
        pauseSleep(400);
        dropFrame();
        name = readTitle();
    }
    return name;
}

/**
 * 双向安全强刷（解决最底房间向下滑不动导致强刷失效的 Bug）：
 * 优先向下滑一间再滑回；若向下滑不动（已在底部），自动改为向上滑一间再滑回！
 */
function forceSwipeRefreshInPlace(expectName) {
    let n0 = expectName || readTitle();
    let n1 = slideOne(1, false);
    if (n0 && n1 && !sameShop(n0, n1)) {
        pauseSleep(500);
        slideOne(-1, false);
        pauseSleep(600);
        return;
    }
    // 向下滑不动（处于列表最底），改用向上滑再滑回
    let n2 = slideOne(-1, false);
    if (n0 && n2 && !sameShop(n0, n2)) {
        pauseSleep(500);
        slideOne(1, false);
        pauseSleep(600);
    }
}

function travelTo(targetName, maxN) {
    log("→ 直奔 " + shortName(targetName));
    for (let step = 0; step < 10; step++) {
        waitIfPaused();
        if (isLiveList()) { enterFirstRoomFromList(); pauseSleep(1200); continue; }

        let here = readTitle();
        if (here && sameShop(here, targetName)) return true;

        let d = dir;
        let ti = indexInOrder(targetName);
        let hi = here ? indexInOrder(here) : curPos;
        if (ti !== -1 && hi !== -1 && ti !== hi) d = (ti > hi) ? 1 : -1;

        let after = slideOne(d, step >= 4);
        if (isStreamClosed()) {
            log("途经房间已下播，自动跳过");
            continue;
        }
        if (!after) continue;

        if (here && sameShop(after, here)) {
            // 滑到物理边界还没找到，反向再试
            let after2 = slideOne(-d, true);
            if (after2 && !sameShop(after2, here)) {
                dir = -d;
                syncOrder(after2, -d, maxN);
                if (sameShop(after2, targetName)) return true;
                continue;
            }
            return false;
        }
        dir = d;
        syncOrder(after, d, maxN);
        if (sameShop(after, targetName)) return true;
    }
    return false;
}

// ==================== 12. 房间等待 / 结果弹窗秒关(含底部圆圈X) / 锁房 / 开奖分流 ====================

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
        let b = findFudai(room, false, 0);
        if (b) {
            // 读出有效倒计时数字则直接信任；仅对纯颜色兜底做 250ms 全模式二次确认（修复 v18 的 light=true 误杀 Bug！）
            if (b.remainSec >= 1 || b.src === "node" || b.src === "pill" || b.src === "pillTag") {
                return b;
            }
            pauseSleep(250);
            dropFrame();
            let b2 = findFudai(room, false, 0);
            if (b2) return b2;
            continue;
        }

        // 若是之前开奖跳走的待强刷房间，或二次回访的 UNKNOWN 房间，等 3.5 秒未见袋自动执行双向强刷！
        if (!didSwipeRefresh && (room.needsForceRefresh || (room.bagState === "UNKNOWN" && room.visitCount > 1)) && (Date.now() - start > 3500)) {
            didSwipeRefresh = true;
            room.needsForceRefresh = false;
            log("[" + room.name + "] 回访未见新袋，执行双向强刷破解不显示 Bug");
            updateFloaty("强刷新袋:" + shortName(room.name));
            forceSwipeRefreshInPlace(room.name);
        }

        if (isLoadingScreen()) { pauseSleep(600); continue; }
        pauseSleep(420);
    }
    return null;
}

/**
 * 动态扫描屏幕中轴线底部圆圈关闭按钮 ⓧ 的高度（解决满X减Y优惠券无“我知道了”按钮的问题）
 */
function findBottomCircleXY() {
    let f = getFrame(300);
    if (!f) return Math.floor(H * 0.723);
    let cx = Math.floor(W * 0.50);
    let minY = Math.floor(H * 0.65), maxY = Math.floor(H * 0.79);
    for (let y = minY; y <= maxY; y += 3) {
        try {
            let c0 = f.pixel(cx, y);
            if (colors.red(c0) > 225 && colors.green(c0) > 225 && colors.blue(c0) > 225) {
                let ct = f.pixel(cx, y - 14), cb = f.pixel(cx, y + 14);
                if (colors.red(ct) < 150 && colors.red(cb) < 150) return y;
            }
        } catch (e) { }
    }
    return Math.floor(H * 0.723);
}

function closeResultPopupOnlyClick() {
    // 1) 无障碍节点「我知道了」
    try {
        let n = textContains("我知道了").findOne(40) || descContains("我知道了").findOne(40);
        if (n) {
            let b = n.bounds();
            safeClick(b.centerX(), b.centerY(), 6, true);
            return true;
        }
    } catch (e) { }

    // 2) OCR「我知道了 / 知道啦」
    let items = ocrRegion(0, Math.floor(H * C.resultTop), W, Math.floor(H * C.resultH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text;
        full += t + " ";
        if (t.indexOf("我知道了") !== -1 || t.indexOf("知道啦") !== -1) {
            safeClick(items[i].x, items[i].y, 6, true);
            return true;
        }
    }

    // 3) 若是未中奖卡片点固定中白按钮，若是满减券/中奖弹窗点底部圆圈 ⓧ（绝不乱按 back() 防止退出直播间！）
    if (full.indexOf("未中奖") !== -1 || full.indexOf("好运在路上") !== -1) {
        safeClick(Math.floor(W * 0.50), Math.floor(H * 0.578), 6, true);
    } else {
        let xy = findBottomCircleXY();
        safeClick(Math.floor(W * 0.50), xy, 5, true);
    }
    return true;
}

function handleResult(room, force) {
    if (!room) return "NONE";
    let now = Date.now();
    if (!force) {
        if (room.endAt <= 0 || now < room.endAt - 12000 || now > room.endAt + 30000) return "NONE";
    }

    let knowNode = null;
    try {
        knowNode = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.85)).findOne(35);
    } catch (e) { }

    let items = ocrRegion(0, Math.floor(H * C.resultTop), W, Math.floor(H * C.resultH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";

    let winStrong = (full.indexOf("填写地址") !== -1 || full.indexOf("收货地址") !== -1 || full.indexOf("去填写") !== -1);
    let winWeak = (full.indexOf("立即领取") !== -1) &&
        (full.indexOf("中奖") !== -1 || full.indexOf("恭喜") !== -1 || full.indexOf("福袋") !== -1);
    let isWin = winStrong || winWeak;
    let isLose = (full.indexOf("未中奖") !== -1 || full.indexOf("好运在路上") !== -1 ||
        full.indexOf("没有中奖") !== -1 || full.indexOf("等1人抽中") !== -1 || full.indexOf("祝你一句") !== -1);

    if (!isWin && !isLose && !knowNode) {
        if (isCouponPopup(full)) {
            log("⚡ 秒关满减券/活动居中弹窗");
            closeResultPopupOnlyClick();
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
            log("🎉🎉 中奖! [" + room.name + "] 累计 " + n + " 次，已截图保存");
            try {
                let sc = captureScreen();
                if (sc) {
                    files.ensureDir("/sdcard/DouyinFudai/shots/");
                    images.save(sc, "/sdcard/DouyinFudai/shots/win_" + shortName(room.name) + "_" + Date.now() + ".png");
                    sc.recycle();
                }
            } catch (e) { }
            try { device.vibrate(2500); } catch (e) { }
        }
        closeResultPopupOnlyClick();
        return "WIN";
    }

    log("⚡ [" + room.name + "] 本轮未中奖，秒关弹窗");
    closeResultPopupOnlyClick();
    return "LOSE";
}

function lockUntilDraw(room) {
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("🔒 锁房狙击 [" + room.name + "] 剩余 " + fmtSec(rem) + " (目标" + joinWindowOf(room) + "s报)");

    let hardStop = Date.now() + 16 * 60 * 1000;
    while (Date.now() < hardStop) {
        waitIfPaused();

        let left = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : 0;

        // 1) 快开奖时才扫开奖结果窗（平时不空耗 OCR）
        if (left <= 6) {
            let r = handleResult(room, false);
            if (r !== "NONE") {
                resetRoomBag(room, true);
                return;
            }
        }

        // 2) 到点压哨报名（带 2.5s 重试防刷间隔）
        if (!room.isJoined && (room.flowCount || 0) < 3 && left > 1 && left <= joinWindowOf(room)) {
            if (Date.now() - (room.lastJoinAttemptAt || 0) > 2500) {
                room.lastJoinAttemptAt = Date.now();
                if (joinFlow(room, null)) continue;
            }
        }

        // 3) 压哨前 12 秒进入 0.3s 极速看表静默狙击态（不点赞、不重度扫屏，确保到点零延迟！）
        if (!room.isJoined && left > joinWindowOf(room) && left <= joinWindowOf(room) + 12) {
            updateFloaty("狙击准备 " + fmtSec(left));
            pauseSleep(300);
            continue;
        }

        // 4) 实时同步左上角最新倒计时（严格单调防向上跳变）与已参与状态
        let b = findFudai(room, true, 0);
        if (b) {
            if (b.remainSec >= 1) {
                let e2 = Date.now() + b.remainSec * 1000;
                let diff = (e2 - room.endAt) / 1000;
                if (room.endAt <= 0 || (diff <= 5 && diff >= -35)) room.endAt = e2;
            }
            if (b.state === "joined" && !room.isJoined) {
                room.isJoined = true;
                room.joinedAt = Date.now();
                countJoinOnce(room, "左上角显示已参与");
            }
        }

        left = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : 0;
        if (room.endAt > 0 && Date.now() > room.endAt + 16000) break;

        if (left > joinWindowOf(room) + 15 || (room.isJoined && left > 10)) {
            humanLike();
        }
        updateFloaty((room.isJoined ? "已报等开奖 " : "守候压哨 ") + fmtSec(Math.max(0, left)));
        pauseSleep(left <= 15 ? 450 : 800);
    }

    // 补抓滞后弹出的结果框
    let t2 = Date.now();
    while (Date.now() - t2 < 8000) {
        if (handleResult(room, true) !== "NONE") break;
        pauseSleep(500);
    }
    resetRoomBag(room, true);
}

/**
 * 开奖后智能分流：
 * - 其他房有急件（如 1房 剩 60s）→ 标记本房「待强刷」，0 秒停留立刻走人！
 * - 其他房无急件 → 原地双向强刷一次，等最多 newBagWaitSec 记下新 5 分钟福袋时间！
 */
function afterDrawSmartAction(room) {
    let urgent = findUrgentOtherRoom(room);
    if (urgent) {
        room.bagState = "UNKNOWN";
        room.needsForceRefresh = true;
        room.lastCheckedAt = Date.now();
        log("⚡ [" + room.name + "] 已开奖！检测到[" + shortName(urgent.room.name) + "]仅剩 " + fmtSec(urgent.rem) + "，不等新袋直奔急件！");
        return;
    }

    log("[" + room.name + "] 无其他急件，原地双向强刷一次等新福袋...");
    updateFloaty("强刷新袋:" + shortName(room.name));
    forceSwipeRefreshInPlace(room.name);
    room.needsForceRefresh = false;

    let maxWait = (parseInt(storage.get("newBagWaitSec", 14), 10) || 14) * 1000;
    let start = Date.now();
    while (Date.now() - start < maxWait) {
        waitIfPaused();
        let b = findFudai(room, false, 0);
        if (b && b.remainSec >= 2) {
            let isNew = syncBag(room, Date.now() + b.remainSec * 1000);
            if (isNew) {
                log("[" + room.name + "] 捕获新福袋 " + fmtSec(b.remainSec));
                if (!isGoodShopBound(room)) judgeRoomPrize(room, b);
                return;
            }
        }
        pauseSleep(800);
    }
    room.bagState = "UNKNOWN";
    room.lastCheckedAt = Date.now();
    log("[" + room.name + "] 新袋暂未上架，标为「未知」稍后重扫");
}

function humanLike() {
    if (!storage.get("randomLike", true)) return;
    if (Date.now() - lastLikeAt < 12000) return;
    if (random(1, 100) > 45) return;
    lastLikeAt = Date.now();

    let zones = [
        { x1: 0.30, x2: 0.41, y1: 0.36, y2: 0.44 },
        { x1: 0.43, x2: 0.54, y1: 0.36, y2: 0.44 },
        { x1: 0.35, x2: 0.48, y1: 0.45, y2: 0.53 },
        { x1: 0.30, x2: 0.42, y1: 0.52, y2: 0.60 }
    ];
    let bx = 0, by = 0, zIdx = 0;
    for (let k = 0; k < 6; k++) {
        zIdx = random(0, zones.length - 1);
        if (zIdx === lastBurstZone && k < 4) continue;
        let z = zones[zIdx];
        bx = random(Math.floor(W * z.x1), Math.floor(W * z.x2));
        by = random(Math.floor(H * z.y1), Math.floor(H * z.y2));
        if (lastBurstX === -1 || Math.hypot(bx - lastBurstX, by - lastBurstY) >= 130) break;
    }
    lastBurstX = bx; lastBurstY = by; lastBurstZone = zIdx;

    let n = random(2, 8);
    let cx = bx, cy = by;
    for (let i = 0; i < n; i++) {
        waitIfPaused();
        cx = Math.max(bx - 16, Math.min(bx + 16, cx + (random(0, 1) === 0 ? 1 : -1) * random(3, 8)));
        cy = Math.max(by - 16, Math.min(by + 16, cy + (random(0, 1) === 0 ? 1 : -1) * random(3, 8)));
        try { press(cx, cy, random(35, 68)); } catch (e) { }
        pauseSleep(random(78, 138));
    }
    pauseSleep(random(300, 600));
}

// ==================== 13. 零空隙紧凑型右侧悬浮窗 ====================

function updateFloaty(status) {
    if (!floatWindow) return;
    let now = Date.now();
    let itemTexts = [];
    let total = Math.min(6, order.length);

    if (total === 0) {
        itemTexts.push("正在读取第1个直播间...");
    } else {
        for (let i = 0; i < total; i++) {
            let nm = order[i];
            let r = findRoomByName(nm);
            let line2 = "   未知(待重扫)";
            if (r) {
                if (isBadRoom(r.key)) line2 = "   非目标(秒过)";
                else if (r.isJoined && r.endAt > now) line2 = "   " + fmtSec((r.endAt - now) / 1000) + " [已参与]";
                else if (r.endAt > now) {
                    let fmt = fmtSec((r.endAt - now) / 1000);
                    line2 = "   " + fmt + (r.prizeOK === true ? (" (" + r.joinTargetSec + "s报)") : " (待验)");
                } else if (r.needsForceRefresh) line2 = "   待强刷重扫";
                else if (r.bagState === "NONE") line2 = "   暂无福袋";
            }
            itemTexts.push((i + 1) + "." + nm + "\n" + line2);
        }
    }

    let joined = parseInt(storage.get("joinCount", 0), 10) || 0;
    ui.run(function () {
        try {
            if (!floatWindow) return;
            if (curName) floatWindow.fwCurName.setText(curName);
            let views = [floatWindow.fwL0, floatWindow.fwL1, floatWindow.fwL2, floatWindow.fwL3, floatWindow.fwL4, floatWindow.fwL5];
            for (let i = 0; i < views.length; i++) {
                if (i < itemTexts.length) { views[i].setText(itemTexts[i]); views[i].setVisibility(0); }
                else { views[i].setText(""); views[i].setVisibility(8); }
            }
            floatWindow.fwStat.setText(isPaused ? "已暂停(点继续)" : ("已抢:" + joined + " | " + (status || "监控中")));
        } catch (e) { }
    });
}

function initFloaty() {
    try {
        floatWindow = floaty.rawWindow(
            <frame bg="#CC000000" padding="5 4" cornerRadius="6dp">
                <vertical w="142dp" margin="0" padding="0">
                    <horizontal gravity="center_vertical" margin="0" padding="0">
                        <text text="当前:" textColor="#BBBBBB" textSize="9.5sp" includeFontPadding="false"/>
                        <text id="fwCurName" text="v19识别中.." textColor="#00FF7F" textSize="10sp" textStyle="bold" maxLines="1" ellipsize="end" marginLeft="2dp" includeFontPadding="false"/>
                    </horizontal>
                    <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>
                    <text id="fwL0" text="" textColor="#FFFFFF" textSize="9sp" includeFontPadding="false" margin="0 1px"/>
                    <text id="fwL1" text="" textColor="#FFFFFF" textSize="9sp" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <text id="fwL2" text="" textColor="#FFFFFF" textSize="9sp" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <text id="fwL3" text="" textColor="#FFFFFF" textSize="9sp" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <text id="fwL4" text="" textColor="#FFFFFF" textSize="9sp" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <text id="fwL5" text="" textColor="#FFFFFF" textSize="9sp" includeFontPadding="false" margin="0 1px" visibility="gone"/>
                    <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>
                    <text id="fwStat" text="已抢:0 | 待机" textColor="#FFD700" textSize="8.5sp" maxLines="1" ellipsize="end" includeFontPadding="false"/>
                    <horizontal gravity="center_vertical" marginTop="3dp">
                        <text id="fwPauseBtn" text="暂停" bg="#E68A00" textColor="#FFFFFF" textSize="9.5sp" textStyle="bold" gravity="center" padding="0 3dp" w="0dp" layout_weight="1" marginRight="3dp"/>
                        <text id="fwStopBtn" text="结束" bg="#D93025" textColor="#FFFFFF" textSize="9.5sp" textStyle="bold" gravity="center" padding="0 3dp" w="0dp" layout_weight="1" marginLeft="3dp"/>
                    </horizontal>
                </vertical>
            </frame>
        );
        floatWindow.setPosition(Math.floor(W * 0.59), Math.floor(H * 0.20));
        floatWindow.setTouchable(true);

        floatWindow.fwPauseBtn.on("click", function () {
            isPaused = !isPaused;
            ui.run(function () {
                try {
                    floatWindow.fwPauseBtn.setText(isPaused ? "继续" : "暂停");
                    floatWindow.fwPauseBtn.attr("bg", isPaused ? "#1E8E3E" : "#E68A00");
                    if (floatWindow.fwStat) floatWindow.fwStat.setText(isPaused ? "已暂停(点继续)" : "已恢复运行");
                } catch (e) { }
            });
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

// ==================== 14. 纯模式 C 主循环 ====================

function mainLoop() {
    let maxN = Math.max(1, Math.min(6, parseInt(storage.get("patrolMaxN", 3), 10) || 3));
    let idleMin = parseInt(storage.get("maxIdleMin", 20), 10) || 20;
    let idleMs = idleMin * 60 * 1000;

    log("=== v19.0 纯模式C启动：前 " + maxN + " 间，报名 " +
        storage.get("joinMinSec", 48) + "~" + storage.get("joinMaxSec", 59) + "s ===");

    lastFoundBagGlobalAt = Date.now();

    if (isLiveList()) {
        log("检测到在「正在直播」列表，自动进第 1 间");
        enterFirstRoomFromList();
        pauseSleep(1400);
    }

    let t0 = readTitle();
    if (t0) {
        syncOrder(t0, 1, maxN);
        getOrCreateRoom(t0, curPos);
    }

    let stopCnt = 0;

    while (true) {
        waitIfPaused();

        if (Date.now() - lastFoundBagGlobalAt > idleMs) {
            log("连续 " + idleMin + " 分钟无目标福袋，自动停止");
            if (storage.get("autoHome", false)) { try { home(); } catch (e) { } }
            break;
        }

        // 1) 识别当前所在直播间（处理列表页与下播页）
        if (isLiveList()) {
            enterFirstRoomFromList();
            pauseSleep(1300);
            continue;
        }
        if (isStreamClosed()) {
            log("当前直播已结束，移除队列并滑向下一间");
            if (curName) removeRoomFromQueue(curName);
            slideOne(dir, false);
            pauseSleep(800);
            continue;
        }

        let here = readTitle();
        if (!here) {
            if (isLoadingScreen()) { pauseSleep(1000); continue; }
            pauseSleep(450);
            dropFrame();
            here = readTitle();
            if (!here) continue;
        }

        syncOrder(here, dir, maxN);
        let room = getOrCreateRoom(here, curPos);

        // 2) 清理结算/满减券弹窗
        let rr = handleResult(room, false);
        if (rr !== "NONE") {
            resetRoomBag(room, true);
            afterDrawSmartAction(room);
            continue;
        }

        // 3) 若是非目标免检房，见名 0 秒直接跳过，不测福袋！
        if (isBadRoom(room.key)) {
            updateFloaty("非目标秒过:" + shortName(room.name));
        } else {
            // 4) 扫描左上角福袋（已绑定目标店直接读时间不重复开窗）
            let bag = waitBagInRoom(room);
            if (bag) {
                lastFoundBagGlobalAt = Date.now();
                let isNew = (bag.remainSec >= 1) ? syncBag(room, Date.now() + bag.remainSec * 1000) : false;
                if (!isNew && room.bagState !== "SEEN") {
                    room.bagState = "SEEN";
                    room.lastSeenAt = Date.now();
                }
                if (bag.state === "joined" && !room.isJoined) {
                    room.isJoined = true;
                    room.joinedAt = Date.now();
                    countJoinOnce(room, "左上角显示已参与");
                }
                if (isNew) log("[" + room.name + "] 发现福袋 " + fmtSec(bag.remainSec));
                if (room.prizeOK === null && bag.remainSec > 0) judgeRoomPrize(room, bag);
            } else {
                room.lastCheckedAt = Date.now();
                if (room.endAt > 0 && Date.now() > room.endAt + 4000 && !room.isJoined) resetRoomBag(room, false);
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

        // 5) 执行五级确定性调度
        let dec = chooseNext(room, maxN);

        if (dec.action === "LOCK") {
            lockUntilDraw(room);
            afterDrawSmartAction(room);
            continue;
        }

        if (dec.action === "GO") {
            log("⚡ 切往最短目标 [" + shortName(dec.room.name) + "] 剩 " + fmtSec(dec.rem));
            if (!travelTo(dec.room.name, maxN)) log("前往失败: " + shortName(dec.room.name));
            continue;
        }

        if (dec.action === "RESCAN") {
            log("🔄 空档回访重扫 [" + shortName(dec.room.name) + "]");
            if (!travelTo(dec.room.name, maxN)) log("回访失败: " + shortName(dec.room.name));
            continue;
        }

        if (dec.action === "STAY") {
            // 所有 X 间已探明且本房就是最短时间：安静驻留并每秒校准左上角时间，绝不无意义乱滑！
            humanLike();
            updateFloaty("驻留最短房 " + fmtSec(dec.rem));
            pauseSleep(950);
            continue;
        }

        // 6) EXPLORE：滑前先判断边界，严格限制在 1..maxN 间内滑动，绝不滑超第 X 间！
        if (maxN <= 1) {
            humanLike();
            updateFloaty("单房监控中");
            pauseSleep(1500);
            continue;
        }
        if (curPos >= maxN - 1 && dir > 0) dir = -1;
        if (curPos <= 0 && dir < 0) dir = 1;

        let before = here;
        let after = slideOne(dir, false);
        if (isStreamClosed()) {
            log("滑入已下播房间，继续跳过");
            continue;
        }
        if (!after || sameShop(after, before)) {
            stopCnt++;
            if (stopCnt >= 2) {
                dir = -dir;
                stopCnt = 0;
                log("触达关注流边界，反向巡查");
            }
        } else {
            stopCnt = 0;
            syncOrder(after, dir, maxN);
            getOrCreateRoom(after, curPos);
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
    let oMode = "mlkit";
    if (ui.ocrRapid.isChecked()) oMode = "rapid";
    else if (ui.ocrPaddle.isChecked()) oMode = "paddle";
    storage.put("ocrMode", oMode);

    storage.put("patrolMaxN", Math.max(1, Math.min(6, parseInt(ui.patrolMaxN.text(), 10) || 3)));
    storage.put("urgentThresholdSec", Math.max(60, Math.min(300, parseInt(ui.urgentThresholdSec.text(), 10) || 130)));
    storage.put("enterWaitSec", Math.max(5, Math.min(30, parseInt(ui.enterWaitSec.text(), 10) || 12)));
    storage.put("newBagWaitSec", Math.max(5, Math.min(40, parseInt(ui.newBagWaitSec.text(), 10) || 14)));
    storage.put("badPrizeSkipMin", Math.max(5, Math.min(180, parseInt(ui.badPrizeSkipMin.text(), 10) || 30)));
    storage.put("maxIdleMin", Math.max(5, Math.min(180, parseInt(ui.maxIdleMin.text(), 10) || 20)));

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
}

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
    toast("v19.0 已启动，请切到抖音");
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