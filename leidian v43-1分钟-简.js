"ui";

/**
 * ============================================================================
 * 抖音福袋助手 · 雷电 v43-1分钟-简（方案B：全新精简重写版）
 * ============================================================================
 *
 * 与 v43-1分钟（基于1万行重构）的区别：
 *   - 剔除约 80% 冗余历史补丁与复杂多房序表重整，全脚本精简至 ~2000 行，清晰好读好改；
 *   - 保留经过 43 版验证的核心雷电底层：1080x1920 比例标定、18%/23% 安全滑屏 + 30% 边界强刷、
 *     洋红密度+橙券排除识袋、实心粉红翼点击「一键发表评论」、「[08]:[27]」弹窗读秒、结果窗安全关 X；
 *   - 支持「指定店名关键词」与「留空手选 + 浮窗『选』键」两种选房模式；
 *   - 导航采用「邻近直接滑，滑偏/遇下播直接退列表按店名点进」，简单可靠；
 *   - 调度逻辑：主动补查未知/待回访房 → 永远蹲剩余时间更短的那间 → 1分钟窗口内报名并锁房 →
 *     开奖后若另一间快开奖直接赶去，否则原地等/强刷，单房无袋定时补刷防卡图标。
 * ============================================================================
 */

// ==================== 0. 存储与标定常量 ====================

let storage = storages.create("dsfudai_leidian_1min_lite");
(function initDefaults() {
    try {
        if (!storage.get("lite_inited", false)) {
            let srcSt = storages.create("dsfudai_leidian_1min");
            if (!srcSt.get("v43_1min_inited", false)) srcSt = storages.create("dsfudai_leidian_v1");
            let keys = [
                "targetRoomsText", "prizeWhiteWords", "prizeBlackWords",
                "onlyTargetPrize", "unknownAsTarget", "weakRodAsTarget",
                "fanClubMode", "swipePct", "swipeMs", "edgeSwipePct",
                "randomLike", "likeMin", "likeMax", "likePerHour",
                "autoHome", "noRoomHome", "joinCount", "winCount"
            ];
            for (let i = 0; i < keys.length; i++) {
                let k = keys[i];
                if (srcSt.contains(k) && !storage.contains(k)) storage.put(k, srcSt.get(k));
            }
            storage.put("patrolMaxN", 2);
            storage.put("enterWaitSec", 16);
            storage.put("newBagWaitSec", 16);
            storage.put("singleIdleRefreshSec", 90);
            storage.put("maxIdleMin", 40);
            storage.put("rushDrawSec", 75);
            storage.put("stayGuardSec", 70);
            storage.put("joinMinSec", 25);
            storage.put("joinMaxSec", 50);
            storage.put("joinConfirmMs", 400);
            storage.put("rescanUnknown", true);
            storage.put("lite_inited", true);
        }
    } catch (e) { }
})();

// 雷电模拟器 1080x1920 实测标定比例
const C = {
    iconY1: 0.138, iconY2: 0.335, iconYDeep: 0.236,
    scanXMax: 0.470, scanXCore: 0.322,
    bagBoxW: 0.100, bagBoxH: 0.062, bagPinkMin: 0.095,
    titleL: 0.135, titleT: 0.050, titleW: 0.360, titleH: 0.032,
    popupTop: 0.330, popupH: 0.670, joinBtnY: 0.905,
    resultTop: 0.200, resultH: 0.660,
    listTop: 0.110, listH: 0.865,
    swipeStartY: 0.500, swipeMidX: 0.500, swipeJitterX: 0.030
};

const DEF_WHITE = "钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿";
const DEF_BLACK = "竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩";
const SWIPE_PCT_MAX = 23;
const TARGET_MAX_LIMIT = 4;

// ==================== 1. UI 界面 ====================

ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音福袋助手 · 雷电 v43-1分钟-简" textSize="19sp" textColor="#1A1A1A" textStyle="bold" marginBottom="2"/>
            <text text="方案B 极简重写版 ｜ 2房轮换 · 主动扫未知 · 永远去更短房 · 1分钟报名锁房" textSize="10.5sp" textColor="#0066CC" marginBottom="8"/>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、目标选房与时间参数" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal gravity="center_vertical">
                        <text text="目标房间数" textSize="12sp" w="95dp"/>
                        <input id="patrolMaxN" inputType="number" text="{{storage.get('patrolMaxN','2')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="个（推荐 2；支持 1~4）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical" marginTop="2">
                        <text text="指定店名关键词" textSize="12sp" w="95dp"/>
                        <input id="targetRoomsText" text="{{storage.get('targetRoomsText','')}}" hint="如 汉鼎官方,汉鼎户外（留空=当前房+选）" w="*" textSize="11.5sp" singleLine="true"/>
                    </horizontal>
                    <text text="填了关键词：只守匹配的那几家，路过无关房自动跳过；留空：启动所在房为1号，可随时手动切房点浮窗「选」设目标。" textSize="10sp" textColor="#888888" marginTop="1" marginBottom="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec','16')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 16；新进房需 12~15 秒才出袋）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="开奖后等新袋" textSize="12sp" w="95dp"/>
                        <input id="newBagWaitSec" inputType="number" text="{{storage.get('newBagWaitSec','16')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（原地等不到再强刷）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="单房无袋补刷" textSize="12sp" w="95dp"/>
                        <input id="singleIdleRefreshSec" inputType="number" text="{{storage.get('singleIdleRefreshSec','90')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（0=关；只剩1间且一直无袋时定时强刷）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="无福袋超时" textSize="12sp" w="95dp"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin','40')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="分钟自动停止" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <Switch id="rescanToggle" text="空档期主动去扫「未知/待回访」的目标房" checked="{{storage.get('rescanUnknown', true)}}" textSize="12sp" marginTop="3"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、1分钟报名与锁房策略" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal gravity="center_vertical">
                        <text text="报名窗口" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec','25')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="~" textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec','50')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒（届时报名，报完绝不离开直到开奖）" textSize="10.5sp" textColor="#0066CC"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="赶开奖阈值" textSize="12sp" w="95dp"/>
                        <input id="rushDrawSec" inputType="number" text="{{storage.get('rushDrawSec','75')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（提前动身+15秒等袋刚好进窗口）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="报名确认等待" textSize="12sp" w="95dp"/>
                        <input id="joinConfirmMs" inputType="number" text="{{storage.get('joinConfirmMs','400')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="毫秒（老机/卡顿可调到 650）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、奖品过滤" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="onlyTargetToggle" text="开启奖品过滤（非目标不报名）" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp"/>
                    <horizontal gravity="center_vertical">
                        <text text="必含词" textSize="12sp" w="55dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', DEF_WHITE)}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除词" textSize="12sp" w="55dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', DEF_BLACK)}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <Switch id="unknownAsTargetToggle" text="读不出奖品时按“目标”处理" checked="{{storage.get('unknownAsTarget', true)}}" textSize="12sp"/>
                    <Switch id="weakRodToggle" text="只出现单个“竿”字也算目标" checked="{{storage.get('weakRodAsTarget', true)}}" textSize="12sp"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="四、互动与设备适配（雷电 1080×1920）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="fanClubGroup" orientation="vertical">
                        <radio id="fcOff" text="遇到需粉丝团福袋：跳过（不花钱）" checked="{{storage.get('fanClubMode','off') === 'off'}}" textSize="12sp"/>
                        <radio id="fcAuto" text="遇到需粉丝团福袋：自动加入（消耗 1 抖币）" checked="{{storage.get('fanClubMode','off') === 'auto'}}" textSize="12sp"/>
                    </radiogroup>
                    <Switch id="randomLikeToggle" text="等待时拟人点赞（开奖前5秒自动停）" checked="{{storage.get('randomLike', true)}}" textSize="12sp"/>
                    <horizontal gravity="center_vertical">
                        <text text="滑动距离" textSize="12sp" w="80dp"/>
                        <input id="swipePct" inputType="number" text="{{storage.get('swipePct','18')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="%（封顶23）  时长" textSize="11sp" textColor="#666666"/>
                        <input id="swipeMs" inputType="number" text="{{storage.get('swipeMs','150')}}" w="44dp" textSize="12sp" gravity="center"/>
                        <text text="ms" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="边界强刷" textSize="12sp" w="80dp"/>
                        <input id="edgeSwipePct" inputType="number" text="{{storage.get('edgeSwipePct','30')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="%（单房冲出关注流用）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <Switch id="autoHomeToggle" text="超时无目标时退回桌面" checked="{{storage.get('autoHome', false)}}" textSize="12sp"/>
                    <Switch id="noRoomHomeToggle" text="目标房全部下播时退回桌面并结束" checked="{{storage.get('noRoomHome', true)}}" textSize="12sp"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="五、数据看板" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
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

// ==================== 2. 全局状态与日志 ====================

let workThread = null, floatWindow = null;
let isPaused = false, isRunning = false;
let W = 0, H = 0;

let rooms = [];          // 所有见过的房间对象
let order = [];          // 物理流中的房间名顺序
let curPos = -1;
let curName = "";
let stopReason = "";
let pendingHome = false;

let lastNavAt = 0, lastArriveAt = 0, lastBackAt = 0, lastLikeAt = 0, lastFoundBagAt = 0;
let patrolTailAt = 0, manualHoldUntil = 0, singleEmptySince = 0;
let manualReq = "", manualReqAt = 0, manualBusy = false;
let floatyFolded = false, floatyOnList = false, floatyAtTop = false, floatyHidden = false;
let tickerOn = false;
let actCur = { text: "", at: 0, ok: 0, endAt: 0 };
let logPath = "";

function pad2(n) { return (n < 10 ? "0" : "") + n; }
function todayStr() { let d = new Date(); return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }
function fmtSec(sec) {
    let s = Math.max(0, Math.round(sec));
    return pad2(Math.floor(s / 60)) + ":" + pad2(s % 60);
}
function cfgNum(k, def, lo, hi) {
    let v = parseInt(storage.get(k, def), 10);
    if (isNaN(v)) v = def;
    return Math.max(lo, Math.min(hi, v));
}
function swipePctCfg() { return Math.min(SWIPE_PCT_MAX, cfgNum("swipePct", 18, 8, 45)); }

function initLogFile() {
    try {
        files.ensureDir("/sdcard/DeepSeekFudai/");
        logPath = "/sdcard/DeepSeekFudai/log_leidian_1min_lite_" + todayStr() + ".log";
        files.append(logPath, "\n===== " + new Date().toTimeString().slice(0, 8) + " 启动 Leidian-v43-1分钟-简 =====\n");
    } catch (e) { logPath = ""; }
}

function log(msg) {
    let d = new Date();
    let line = "[" + pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()) + "] " + msg;
    try { console.log(line); } catch (e) { }
    if (logPath) { try { files.append(logPath, line + "\n"); } catch (e) { } }
    try { ui.run(function () { try { if (ui.logText) ui.logText.setText("最近：" + line); } catch (e) { } }); } catch (e) { }
}

function act(text, ok) {
    let o = ok > 0 ? 1 : (ok < 0 ? -1 : 0);
    if (actCur.text === text && actCur.ok === o) return;
    actCur = { text: String(text || ""), at: Date.now(), ok: o, endAt: o ? Date.now() : 0 };
    try { renderFloaty(false); } catch (e) { }
}

function refreshStatUI() {
    let j = parseInt(storage.get("joinCount", 0), 10) || 0;
    let w = parseInt(storage.get("winCount", 0), 10) || 0;
    try { ui.run(function () { try { if (ui.statText) ui.statText.setText("累计参与：" + j + " 次 | 累计中奖：" + w + " 次"); } catch (e) { } }); } catch (e) { }
}

// ==================== 3. 截屏 / OCR / 点击 / 滑动 ====================

let _frame = null, _frameAt = 0, ocrEngine = null;

function getFrame(maxAge) {
    let age = maxAge || 700;
    if (_frame && (Date.now() - _frameAt) <= age) return _frame;
    if (_frame) { try { _frame.recycle(); } catch (e) { } _frame = null; }
    try { _frame = captureScreen(); } catch (e) { _frame = null; }
    _frameAt = Date.now();
    return _frame;
}
function dropFrame() {
    if (_frame) { try { _frame.recycle(); } catch (e) { } _frame = null; }
    _frameAt = 0;
}

function initOcr() {
    try {
        if (typeof $ocr !== "undefined" && typeof $ocr.create === "function") {
            try {
                ocrEngine = $ocr.create({ models: "default" });
                log("OCR 引擎: $ocr.create");
                return true;
            } catch (e1) { }
        }
        if (typeof ocr !== "undefined") {
            try { ocr.mode = "mlkit"; } catch (e2) { }
            if (ocr.mlkit && typeof ocr.mlkit.detect === "function") { ocrEngine = ocr.mlkit; log("OCR 引擎: ML Kit"); return true; }
            if (typeof ocr.detect === "function") { ocrEngine = ocr; log("OCR 引擎: 全局 ocr"); return true; }
        }
    } catch (e) { }
    return false;
}

function ocrRegion(l, t, w, h, scale) {
    let out = [], frame = getFrame();
    if (!frame || !ocrEngine) return out;
    let fw = 0, fh = 0;
    try { fw = frame.getWidth(); fh = frame.getHeight(); } catch (e) { return out; }
    let L = Math.max(0, Math.floor(l)), T = Math.max(0, Math.floor(t));
    let Wd = Math.floor(Math.min(w, fw - L)), Hd = Math.floor(Math.min(h, fh - T));
    if (Wd < 8 || Hd < 6) return out;
    let clip = null, scaled = null;
    try {
        clip = images.clip(frame, L, T, Wd, Hd);
        if (!clip) return out;
        let img = clip, sc = 1.0;
        if (scale && scale > 1.05 && typeof images.scale === "function") {
            scaled = images.scale(clip, scale, scale);
            if (scaled) { img = scaled; sc = scale; }
        }
        let raw = ocrEngine.detect(img);
        if (!raw || !raw.length) return out;
        for (let i = 0; i < raw.length; i++) {
            let it = raw[i], txt = typeof it === "string" ? it : (it && (it.text || it.label) || "");
            if (!txt) continue;
            let cx = Math.floor(Wd / 2), cy = Math.floor(Hd / 2), b = it.bounds || it.rect;
            if (b) {
                try {
                    if (typeof b.centerX === "function") { cx = Math.floor(b.centerX() / sc); cy = Math.floor(b.centerY() / sc); }
                    else if (typeof b.left === "number") { cx = Math.floor(((b.left + b.right) / 2) / sc); cy = Math.floor(((b.top + b.bottom) / 2) / sc); }
                } catch (e) { }
            }
            out.push({ raw: String(txt), text: String(txt).replace(/\s+/g, ""), x: L + cx, y: T + cy });
        }
    } catch (e) {
    } finally {
        if (scaled) { try { scaled.recycle(); } catch (e) { } }
        if (clip) { try { clip.recycle(); } catch (e) { } }
    }
    return out;
}

function waitIfPaused() { while (isPaused && isRunning) sleep(200); }
function pauseSleep(ms) {
    let left = Math.floor(ms);
    while (left > 0 && isRunning) { waitIfPaused(); let s = Math.min(200, left); sleep(s); left -= s; }
}
function pauseSleepManual(ms) {
    let left = Math.floor(ms);
    while (left > 0 && isRunning) {
        waitIfPaused();
        if (manualReq) return;
        let s = Math.min(100, left); sleep(s); left -= s;
    }
}

function safeTap(x, y, waitMs) {
    waitIfPaused();
    let tx = Math.max(8, Math.min(W - 8, Math.floor(x + random(-6, 6))));
    let ty = Math.max(8, Math.min(H - 8, Math.floor(y + random(-6, 6))));
    let nearFw = !!floatWindow && (tx > W * 0.55 && ty > H * 0.14 && ty < H * 0.62);
    if (nearFw) { try { floatWindow.setTouchable(false); } catch (e) { } sleep(45); }
    try { press(tx, ty, random(40, 75)); } catch (e) { }
    dropFrame();
    if (nearFw) { sleep(45); try { floatWindow.setTouchable(true); } catch (e) { } }
    pauseSleep(waitMs || random(450, 700));
}

function swipePct(dirn, pct) {
    pct = Math.max(8, Math.min(55, pct || swipePctCfg()));
    let base = cfgNum("swipePct", 18, 8, 45);
    let ms = cfgNum("swipeMs", 150, 60, 900);
    if (base > 0 && Math.abs(pct - base) > 0.5) ms = Math.round(ms * pct / base);
    ms = Math.max(90, Math.min(900, Math.floor(ms * (0.85 + Math.random() * 0.30))));
    let dist = Math.floor(H * pct / 100);
    let sx = Math.floor(W * C.swipeMidX) + random(-Math.floor(W * C.swipeJitterX), Math.floor(W * C.swipeJitterX));
    let ex = sx + random(-15, 15);
    let ys = Math.floor(H * C.swipeStartY) + random(-18, 18);
    ys = Math.max(Math.floor(H * 0.36), Math.min(Math.floor(H * 0.60), ys));
    let ye = dirn > 0 ? Math.max(Math.floor(H * 0.10), ys - dist) : Math.min(Math.floor(H * 0.88), ys + dist);
    try { swipe(sx, ys, ex, ye, ms); } catch (e) { }
    lastNavAt = Date.now();
    dropFrame();
}

// ==================== 4. 店名 / 目标房模型 / 页面判断 ====================

function cleanName(raw) {
    let t = String(raw || "").replace(/\s+/g, "");
    t = t.replace(/抖音商城双11|抖音商城|抖音旗舰|关注的店|互关|已关注|加关注|正在直播|正在直|直播中|口碑分|月涨粉|万人搜过|店铺回购|好评率|好评/g, "");
    t = t.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "");
    let m = t.match(/^(.*?(?:旗舰店|专卖店|专营店|官方店|渔具店|钓具店|户外店|小店))/);
    if (m && m[1].length >= 3) return m[1];
    let m2 = t.match(/^(.*?(?:旗舰|专卖|专营))/);
    if (m2 && m2[1].length >= 2) return m2[1] + "店";
    return t.slice(0, 12);
}

function coreKey(s) {
    return String(s || "").replace(/(旗舰店|专卖店|专营店|官方店|渔具店|钓具店|户外店|直播间)/g, "").replace(/\s+/g, "").slice(0, 4);
}

function sameShop(a, b) {
    let ca = cleanName(a), cb = cleanName(b);
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    if ((ca.indexOf("户外") !== -1) !== (cb.indexOf("户外") !== -1)) return false;
    let offA = ca.indexOf("官方") !== -1, offB = cb.indexOf("官方") !== -1;
    if (offA !== offB && ca.indexOf("官") === -1 && cb.indexOf("官") === -1) return false;
    let ka = coreKey(ca), kb = coreKey(cb);
    return ka.length >= 2 && kb.length >= 2 && (ka === kb || ca.indexOf(kb) !== -1 || cb.indexOf(ka) !== -1);
}

function getTargetKeywords() {
    let raw = String(storage.get("targetRoomsText", "") || "").trim();
    if (!raw) return [];
    let arr = raw.split(/[,，、;；\n\s]+/), out = [];
    for (let i = 0; i < arr.length; i++) { let s = String(arr[i] || "").trim(); if (s) out.push(s); }
    return out;
}

function hasTargetFilter() { return getTargetKeywords().length > 0; }
function maxTargetCount() {
    let n = cfgNum("patrolMaxN", 2, 1, TARGET_MAX_LIMIT);
    let k = getTargetKeywords().length;
    return k > n ? Math.min(TARGET_MAX_LIMIT, k) : n;
}

function roomMatchesKeyword(roomName, kw) {
    let rn = String(roomName || "").trim(), rw = String(kw || "").trim();
    if (!rn || !rw) return false;
    let cn = cleanName(rn) || rn, cw = cleanName(rw) || rw;
    if (sameShop(cn, cw)) return true;
    if (cw.indexOf("户外") !== -1 && cn.indexOf("户外") === -1) return false;
    if (cw.indexOf("官方") !== -1 && cn.indexOf("官方") === -1 && cn.indexOf("官") === -1) return false;
    return (cw.length >= 2 && cn.indexOf(cw) !== -1) || (rw.length >= 2 && rn.indexOf(rw) !== -1);
}

function matchesAnyKeyword(name) {
    let kws = getTargetKeywords();
    for (let i = 0; i < kws.length; i++) if (roomMatchesKeyword(name, kws[i])) return true;
    return false;
}

function isTargetSlot(r) {
    if (!r || r.manualExclude) return false;
    if (r.manualTarget) return true;
    if (hasTargetFilter()) return matchesAnyKeyword(r.name);
    return r.isTarget !== false;
}
function isActiveTarget(r) { return !!(r && !r.closed && isTargetSlot(r)); }
function activeTargets() {
    let out = [];
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (r && isActiveTarget(r)) out.push(r);
    }
    return out;
}
function targetOrderRooms() {
    let out = [];
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (r && isTargetSlot(r)) out.push(r);
    }
    return out;
}
function activeTargetCount() { return activeTargets().length; }

function allKeywordsMatched() {
    let kws = getTargetKeywords();
    if (!kws.length) return activeTargetCount() >= maxTargetCount();
    for (let i = 0; i < kws.length; i++) {
        let ok = false;
        for (let j = 0; j < order.length; j++) {
            let r = findRoomByName(order[j]);
            if (r && !r.closed && !r.manualExclude && roomMatchesKeyword(r.name, kws[i])) { ok = true; break; }
        }
        if (!ok) return false;
    }
    return true;
}

function findRoomByName(nm) {
    if (!nm) return null;
    for (let i = 0; i < rooms.length; i++) if (sameShop(nm, rooms[i].name)) return rooms[i];
    return null;
}

function indexInOrder(nm) {
    if (!nm) return -1;
    for (let i = 0; i < order.length; i++) if (sameShop(nm, order[i])) return i;
    return -1;
}

function getOrCreateRoom(name, pos) {
    let nm = cleanName(name) || name;
    let r = findRoomByName(nm);
    if (r) {
        if (typeof pos === "number" && pos >= 0) r.pos = pos;
        if (r.closed) {
            r.closed = false; r.bagState = "UNKNOWN"; r.lastCheckedAt = 0;
            r.noneUntil = 0; r.refreshCnt = 0; r.navFailUntil = 0;
            log("[" + r.name + "] 重新开播");
        }
        return r;
    }
    r = {
        name: nm, pos: pos || 0, bagKey: "", endAt: 0, endAtSrc: "",
        joinTargetSec: 0, prizeOK: null, prizeText: "", bagState: "UNKNOWN",
        noneUntil: 0, isJoined: false, joinedAt: 0, countedBagKey: "", winBagKey: "",
        needFanClub: false, flowCount: 0, joinFailedAt: 0, nextJoinTryAt: 0,
        lastCheckedAt: 0, visitPurpose: "", timeGapTriedAt: 0, timeGapFailAt: 0, timeGapFailCnt: 0,
        navFailUntil: 0, timeBugUntil: 0, tailAt: 0, refreshCnt: 0, hasBag: false, needTime: false,
        couponXs: [], closed: false, isTarget: true, manualTarget: false, manualExclude: false,
        pinnedTarget: false, manualSelectAt: 0
    };
    r.isTarget = hasTargetFilter() ? matchesAnyKeyword(nm) : (activeTargetCount() < maxTargetCount());
    rooms.push(r);
    return r;
}

function syncOrder(seen, d) {
    if (!seen) return;
    let idx = indexInOrder(seen);
    if (idx !== -1) { curPos = idx; curName = order[idx]; return; }
    if (order.length === 0 || curPos < 0) {
        order.push(seen); curPos = order.length - 1; curName = seen; return;
    }
    if ((d || 1) > 0) {
        let at = curPos + 1;
        if (at < order.length) order.splice(at, 0, seen);
        else order.push(seen);
        curPos = at;
    } else {
        order.splice(curPos, 0, seen);
    }
    curName = seen;
}

function isDouyinForeground() {
    try { let p = currentPackage(); return !p || p.indexOf("aweme") !== -1 || p.indexOf("douyin") !== -1; } catch (e) { return true; }
}

function isLiveList() {
    try { if (textContains("正在直播").boundsInside(0, 0, W, Math.floor(H * 0.20)).findOne(150)) return true; } catch (e) { }
    try {
        let items = ocrRegion(Math.floor(W * 0.03), Math.floor(H * 0.025), Math.floor(W * 0.94), Math.floor(H * 0.075), 1.0);
        for (let i = 0; i < items.length; i++) {
            let t = String(items[i].text || "");
            if (t.indexOf("正在直播") !== -1 || t.indexOf("更多直播") !== -1) return true;
        }
    } catch (e) { }
    return false;
}

function hasLiveInputQuick() {
    try { return !!(textContains("说点什么").boundsInside(0, Math.floor(H * 0.78), W, H).findOnce()); } catch (e) { return false; }
}

function feedUiHit() {
    try {
        let topH = Math.floor(H * 0.14);
        if (text("推荐").boundsInside(0, 0, W, topH).findOnce() && text("关注").boundsInside(0, 0, W, topH).findOnce()) return true;
    } catch (e) { }
    return false;
}

function isEndedPageFast() {
    if (hasLiveInputQuick()) return false;
    let kws = ["直播已结束", "本场已结束", "直播结束", "主播已下播", "直播间已关闭"];
    try {
        for (let i = 0; i < kws.length; i++) if (textContains(kws[i]).findOne(20)) return true;
    } catch (e) { }
    return false;
}

const BAD_LABELS = /^(热点|经验|推荐|关注|精选|热门|同城|朋友|商城|团购|小黄车|购物车|优惠券|领券|讲解中|直播中|直播|小时榜|人气榜|总榜|榜单|图集|图文|合集|视频|更多|展开|收起)$/;
const NOISE_SUBS = ["抖音商城", "关注的店", "互关", "已关注", "加关注", "正在直", "直播中", "销量", "搜过",
    "口碑", "涨粉", "好评", "回购", "粉丝团", "点赞", "榜单", "小时榜", "人气榜", "总榜", "本场",
    "在线", "观看", "优惠", "领券", "团购", "小黄车", "购物车", "讲解中", "秒杀", "链接", "万人",
    "热度", "排名", "爆款", "热卖", "专享", "立减", "满减", "包邮", "运费"];
function isNoiseTitle(t) {
    let s = String(t || "");
    for (let i = 0; i < NOISE_SUBS.length; i++) if (s.indexOf(NOISE_SUBS[i]) !== -1) return true;
    return false;
}
function isPlausibleTitle(nm) {
    let s = cleanName(nm);
    if (!s || s.length < 2 || s.length > 14) return false;
    if (BAD_LABELS.test(s) || isNoiseTitle(s) || /(年老店|年小店|年店铺|回头客|人好评|人已购|万件|第\d+名|^\d+[万千百十.+]*$)/.test(s)) return false;
    if (matchesAnyKeyword(s) || findRoomByName(s)) return true;
    if (/(店|旗舰|官方|户外|专卖|专营|渔具|钓具|直播间)/.test(s)) return true;
    return /^[\u4e00-\u9fa5A-Za-z0-9]{2,12}$/.test(s) && !feedUiHit();
}

function readTitle() {
    try {
        let nodes = className("android.widget.TextView").boundsInside(0, Math.floor(H * 0.015), Math.floor(W * 0.70), Math.floor(H * 0.105)).find();
        if (nodes && nodes.length) {
            let best = "", bestSc = 0;
            for (let i = 0; i < nodes.length; i++) {
                let t = "", cy = 0;
                try { t = nodes[i].text() || ""; cy = nodes[i].bounds().centerY(); } catch (e) { continue; }
                if (isNoiseTitle(t)) continue;
                let nm = cleanName(t);
                if (!isPlausibleTitle(nm)) continue;
                let sc = (cy > 0 && cy <= H * 0.072 ? 1.5 : 0) +
                    (/(旗舰店|专卖店|官方店|户外店|店)$/.test(nm) ? 3 : 0) +
                    (nm.indexOf("官方") !== -1 || nm.indexOf("户外") !== -1 ? 2 : 0) +
                    Math.min(nm.length, 10) / 10;
                if (sc > bestSc) { bestSc = sc; best = nm; }
            }
            if (best) return best;
        }
    } catch (e) { }
    let items = ocrRegion(Math.floor(W * C.titleL), Math.floor(H * C.titleT), Math.floor(W * C.titleW), Math.floor(H * C.titleH), 1.3);
    let acc = "";
    for (let i = 0; i < items.length; i++) if (!isNoiseTitle(items[i].text)) acc += items[i].text || "";
    let nm2 = cleanName(acc);
    return isPlausibleTitle(nm2) ? nm2 : "";
}

// ==================== 5. 福袋识别 / 弹窗读秒 / 报名 / 关窗 ====================

function isBagPink(r, g, b) { return r >= 168 && b >= 108 && g <= r - 38 && b >= g - 30 && (r - g) >= 40; }
function isCouponOrange(r, g, b) { return r >= 180 && g >= 100 && g <= 210 && b <= 122 && (r - b) >= 85 && (g - b) >= 35; }

function pinkDensity(f, cx, cy, hw, hh) {
    let hit = 0, org = 0, tot = 0;
    let sx = Math.max(6, Math.floor(hw / 4)), sy = Math.max(6, Math.floor(hh / 4));
    for (let dy = -hh; dy <= hh; dy += sy) {
        for (let dx = -hw; dx <= hw; dx += sx) {
            let x = cx + dx, y = cy + dy;
            if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
            let c = null; try { c = f.pixel(x, y); } catch (e) { continue; }
            if (!c) continue;
            let r = colors.red(c), g = colors.green(c), b = colors.blue(c);
            tot++;
            if (isBagPink(r, g, b)) hit++; else if (isCouponOrange(r, g, b)) org++;
        }
    }
    return tot < 20 ? { ratio: 0, org: 0 } : { ratio: hit / tot, org: org / tot };
}

function isCouponX(room, x) {
    if (!room || !room.couponXs || !room.couponXs.length) return false;
    let now = Date.now(), tol = Math.floor(W * 0.055);
    for (let i = room.couponXs.length - 1; i >= 0; i--) {
        if (now - room.couponXs[i].at > 180000) { room.couponXs.splice(i, 1); continue; }
        if (Math.abs(room.couponXs[i].x - x) <= tol) return true;
    }
    return false;
}
function memoCouponX(room, x) {
    if (!room || !(x > 0)) return;
    if (!room.couponXs) room.couponXs = [];
    room.couponXs.push({ x: x, at: Date.now() });
}

function refineBagPoint(cand) {
    if (!cand || !(cand.x > 0)) return null;
    let f = getFrame(300);
    if (!f) return cand;
    let hw = Math.floor(W * C.bagBoxW / 2), hh = Math.floor(H * C.bagBoxH / 2);
    let minX = Math.max(Math.floor(W * 0.025), cand.x - Math.floor(W * 0.14));
    let maxX = Math.min(Math.floor(W * C.scanXMax), cand.x + Math.floor(W * 0.14));
    let step = Math.max(8, Math.floor(W * 0.015)), ys = [cand.y, Math.floor(H * 0.194)];
    let best = null;
    for (let yi = 0; yi < ys.length; yi++) {
        let y = ys[yi];
        if (y < H * C.iconY1 || y > H * C.iconY2) continue;
        for (let x = minX; x <= maxX; x += step) {
            let d = pinkDensity(f, x, y, hw, hh);
            if (d.ratio < C.bagPinkMin || d.org > d.ratio) continue;
            let sc = d.ratio - d.org * 0.7 + (y >= H * 0.172 && y <= H * 0.208 ? 0.06 : 0);
            if (!best || sc > best.score) best = { x: x, y: y, ratio: d.ratio, org: d.org, score: sc };
        }
    }
    return best;
}

function findBagIcon(room) {
    let f = getFrame();
    if (!f) return null;
    let hw = Math.floor(W * C.bagBoxW / 2), hh = Math.floor(H * C.bagBoxH / 2);
    let x1 = Math.floor(W * 0.012) + hw, x2 = Math.floor(W * C.scanXMax) - hw;
    let y1 = Math.floor(H * C.iconY1) + hh, y2 = Math.floor(H * C.iconY2) - hh;
    let stepX = Math.max(9, Math.floor(hw / 6)), stepY = Math.max(9, Math.floor(hh / 6));
    let coreX = Math.floor(W * C.scanXCore), yDeep = Math.floor(H * C.iconYDeep);
    let best = null;
    for (let y = y1; y <= y2; y += stepY) {
        for (let x = x1; x <= x2; x += stepX) {
            let c = null; try { c = f.pixel(x, y); } catch (e) { continue; }
            if (!c || !isBagPink(colors.red(c), colors.green(c), colors.blue(c))) continue;
            let d = pinkDensity(f, x, y, hw, hh);
            if (d.ratio < C.bagPinkMin || d.org > d.ratio) continue;
            if (room && isCouponX(room, x) && d.org > 0.02) continue;
            if (x > coreX && (d.ratio < 0.130 || d.org > 0.02)) continue;
            if (y > yDeep && (x > Math.floor(W * 0.240) || d.ratio < 0.165 || d.org > 0.02)) continue;
            let sc = d.ratio - d.org * 0.7 + (y >= H * 0.172 && y <= H * 0.208 ? 0.08 : 0);
            if (!best || sc > best.score) best = { x: x, y: y, ratio: d.ratio, score: sc };
        }
    }
    return best;
}

function waitBagInRoom(room, maxMs) {
    let waitMs = maxMs || cfgNum("enterWaitSec", 16, 12, 30) * 1000;
    let sinceNav = Date.now() - lastNavAt;
    if (!maxMs && lastNavAt > 0 && sinceNav < 16000 && !(room.endAt > Date.now() + 5000)) {
        waitMs = Math.max(waitMs, 16000 - sinceNav);
    }
    let t0 = Date.now();
    while (Date.now() - t0 < waitMs) {
        waitIfPaused();
        if (manualReq || !isRunning || isEndedPageFast()) return null;
        let b = findBagIcon(room);
        if (b) {
            pauseSleep(200);
            dropFrame();
            let b2 = findBagIcon(room);
            return b2 || b;
        }
        pauseSleep(320);
    }
    return null;
}

function parseSec(s) {
    let raw = String(s || "");
    if (/(?:分钟前|小时前|天前|秒前|正在浏)/.test(raw)) return 0;
    let t = raw.replace(/[Oo〇○]/g, "0").replace(/[lI|!]/g, "1").replace(/：/g, ":").replace(/\s+/g, "");
    let m = t.match(/(\d{1,2}):(\d{2})/);
    if (m) {
        let mm = parseInt(m[1], 10), ss = parseInt(m[2], 10);
        if (mm <= 20 && ss < 60 && (mm * 60 + ss) >= 1) return mm * 60 + ss;
    }
    let m2 = t.match(/(\d{1,2})分(?:(\d{1,2})秒?)?/);
    if (m2) {
        let mm2 = parseInt(m2[1], 10), ss2 = m2[2] ? parseInt(m2[2], 10) : 0;
        if (mm2 <= 20 && ss2 < 60 && (mm2 * 60 + ss2) >= 1) return mm2 * 60 + ss2;
    }
    return 0;
}

function pickPopupCountdown(items) {
    let yMax = Math.floor(H * 0.630), anchorY = -1;
    let anchors = ["后开奖", "后结束", "后截止", "距开奖", "距结束", "剩余"];
    for (let a = 0; a < anchors.length && anchorY < 0; a++) {
        for (let i = 0; i < items.length; i++) {
            if (items[i].y <= yMax && items[i].text.indexOf(anchors[a]) !== -1 && !/(活动|整场|本场|整点|红包|优惠|券|有效)/.test(items[i].text)) {
                anchorY = items[i].y; break;
            }
        }
    }
    if (anchorY < 0) {
        for (let i = 0; i < items.length; i++) {
            if (items[i].y <= yMax && (/已参[与予]\//.test(items[i].text) || /已参[与予]$/.test(items[i].text))) {
                anchorY = items[i].y; break;
            }
        }
    }
    if (anchorY < 0) return 0;
    let row = [];
    for (let i = 0; i < items.length; i++) if (Math.abs(items[i].y - anchorY) <= Math.floor(H * 0.032)) row.push(items[i]);
    if (!row.length) return 0;
    let bestSingle = 0;
    for (let i = 0; i < row.length; i++) {
        let s1 = parseSec(row[i].raw || row[i].text);
        if (s1 >= 2 && s1 > bestSingle) bestSingle = s1;
    }
    if (bestSingle >= 2) return bestSingle;
    row.sort(function (a, b) { return a.x - b.x; });
    let merged = "";
    for (let i = 0; i < row.length; i++) merged += (row[i].raw || row[i].text || "") + " ";
    let clean = merged.replace(/[Oo〇○]/g, "0").replace(/[lI|!]/g, "1").replace(/：/g, ":")
        .replace(/[\d０-９]{1,6}[万千百十]?[人入八Aλ]?\s*已参[与予]\s*\/?/g, " ");
    let sec = parseSec(clean);
    if (sec >= 2) return sec;
    let ms = clean.replace(/\s+/g, " ").match(/(\d{1,2})\s*[:：.\s]\s*(\d{2})\s*(?:后开奖|后结束|后截止|后|$)/);
    if (ms) {
        let mm = parseInt(ms[1], 10), ss = parseInt(ms[2], 10);
        if (mm <= 20 && ss < 60 && (mm * 60 + ss) >= 2) return mm * 60 + ss;
    }
    return 0;
}

function findJoinButtonByBand() {
    let f = getFrame(300);
    if (!f) return null;
    let y1 = Math.floor(H * 0.855), y2 = Math.floor(H * 0.945);
    let leftXs = [0.14, 0.22, 0.28], midXs = [0.38, 0.50, 0.62], rightXs = [0.72, 0.78, 0.86];
    let topY = -1, botY = -1, bridgeRows = 0, step = Math.max(3, Math.floor(H * 0.0035));
    for (let y = y1; y <= y2; y += step) {
        let lc = 0, rc = 0, mcPink = 0, mcValid = 0;
        for (let i = 0; i < 3; i++) {
            try {
                let cL = f.pixel(Math.floor(W * leftXs[i]), y);
                if (colors.red(cL) >= 185 && colors.green(cL) <= 135 && colors.blue(cL) >= 65 && (colors.red(cL) - colors.green(cL)) >= 80) lc++;
                let cR = f.pixel(Math.floor(W * rightXs[i]), y);
                if (colors.red(cR) >= 185 && colors.green(cR) <= 135 && colors.blue(cR) >= 65 && (colors.red(cR) - colors.green(cR)) >= 80) rc++;
            } catch (e) { }
        }
        if (lc >= 2 && rc >= 2) {
            for (let i = 0; i < 3; i++) {
                try {
                    let cM = f.pixel(Math.floor(W * midXs[i]), y);
                    let r = colors.red(cM), g = colors.green(cM), b = colors.blue(cM);
                    let pk = (r >= 185 && g <= 135 && b >= 65 && (r - g) >= 80), wh = (r >= 195 && g >= 180 && b >= 180);
                    if (pk) mcPink++;
                    if (pk || wh) mcValid++;
                } catch (e) { }
            }
            if (mcValid >= 2) { if (mcPink >= 2) bridgeRows++; if (topY < 0) topY = y; botY = y; }
        }
    }
    return (bridgeRows >= 2 && topY > 0 && (botY - topY) >= Math.floor(H * 0.025))
        ? { x: Math.floor(W * 0.5), y: Math.floor((topY + botY) / 2) } : null;
}

function isFudaiPopupOpen() {
    try {
        if (textContains("超级福袋").findOnce() || textContains("一键发表评论").findOnce() || textContains("请勿离开直播间").findOnce()) return true;
    } catch (e) { }
    return !!findJoinButtonByBand();
}

function hasRedJoinButtonQuick(d) {
    if (d && (d.hasTodo || d.hasCommentBtn)) return true;
    try {
        if (textContains("一键发表评论").findOnce() || textContains("一键评论").findOnce()) return true;
    } catch (e) { }
    return !!findJoinButtonByBand();
}

function closePopup() {
    try {
        let kn = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(45);
        if (kn) {
            let kb = kn.bounds();
            safeTap(kb.centerX(), kb.centerY(), 250);
            if (!isFudaiPopupOpen() && hasLiveInputQuick()) return true;
        }
    } catch (e) { }
    let ys = [0.262, 0.225, 0.190];
    for (let i = 0; i < ys.length; i++) {
        if (!isFudaiPopupOpen() && hasLiveInputQuick()) return true;
        safeTap(W * 0.5, H * ys[i], 220);
        if (!isFudaiPopupOpen() && hasLiveInputQuick()) return true;
    }
    if (!hasLiveInputQuick() && !isLiveList() && !feedUiHit() && Date.now() - lastBackAt > 2500) {
        lastBackAt = Date.now();
        try { back(); } catch (e) { }
        pauseSleep(650);
    }
    return !isFudaiPopupOpen();
}

function readPopupDetail() {
    let items = ocrRegion(0, Math.floor(H * C.popupTop), W, Math.floor(H * C.popupH), 1.0);
    let full = "", prize = "", joinBtn = null;
    for (let i = 0; i < items.length; i++) {
        let it = items[i], t = it.text || "";
        full += t + " ";
        if (t.indexOf("一键发表") !== -1 || (t.indexOf("发表评论") !== -1 && it.y >= H * 0.80)) joinBtn = it;
        if (!/(任务|已完成|参与|评论|关注|点赞|粉丝团|加入|倒计时|后开奖|开奖|抽奖|规则|说明|人已|领取|查看|0元|免单|仅剩|点击|即可|剩余|距结束|浏览|分享|立即|去完成)/.test(t)) {
            prize += t.replace(/超级福袋|福袋奖品|福袋|奖品|恭喜|获得/g, "") + " ";
        }
    }
    full = full.replace(/[\s\u00a0\u3000]+/g, "");
    let isF = /(超级福袋|福袋奖品|一键发表评论|请勿离开直播间|后开奖|任务已完成)/.test(full) || !!joinBtn;
    let looksF = isF || (full.indexOf("福袋") !== -1);
    let joinedStrong = /(任务已完成|等待开奖|请勿离开直播间|抽奖资格哦|参与成功|已参与抽奖)/.test(full);
    let progSrc = full.replace(/图集[\d\/]+/g, "");
    let mProg = progSrc.match(/(?:福袋任务|任务)[^\d(]{0,6}\(?([0-4])\/([1-5])\)?|\(([0-4])\/([1-5])\)/);
    let taskRatioTodo = !!(mProg && parseInt(mProg[1] || mProg[3], 10) < parseInt(mProg[2] || mProg[4], 10));
    let hasTodo = taskRatioTodo || /(未达成|去完成|立即参与|一键发表评论|发表评论)/.test(full);
    if (!hasTodo && !joinBtn && full.indexOf("已达成") !== -1) joinedStrong = true;
    let minSec = pickPopupCountdown(items);
    if (!minSec && (isF || looksF)) {
        let fast = ocrRegion(Math.floor(W * 0.35), Math.floor(H * 0.41), Math.floor(W * 0.63), Math.floor(H * 0.19), 2.4);
        minSec = pickPopupCountdown(fast);
    }
    return {
        items: items, full: full, prizeText: prize.trim(), minSec: minSec,
        isFudai: isF, looksFudai: looksF, joinBtn: joinBtn, joinedStrong: joinedStrong,
        hasTodo: hasTodo, hasRedBtn: hasTodo || !!joinBtn || !!findJoinButtonByBand(),
        fanClubBtn: /(加入粉丝团|加入购物粉丝团)/.test(full),
        hasCommentBtn: /(一键发表评论|发表评论)/.test(full) || !!joinBtn,
        drawEnded: (minSec <= 0 && !joinBtn && !/(一键发表评论|发表评论)/.test(full)) && /(开奖结束|本场已结束|已开奖)/.test(full)
    };
}

function readPopupTimeRetry(dPre) {
    let d = dPre || readPopupDetail();
    if (!d.isFudai && !d.looksFudai) return { sec: 0, d: d };
    if (d.minSec > 0) return { sec: d.minSec, d: d };
    for (let i = 0; i < 2; i++) {
        pauseSleep(450);
        dropFrame();
        let d2 = readPopupDetail();
        if (d2.minSec > 0) return { sec: d2.minSec, d: d2 };
        if (d2.isFudai || d2.looksFudai) d = d2;
    }
    return { sec: 0, d: d };
}

function recheckDrawEndedPopup(dInit) {
    if (!dInit || !dInit.drawEnded) return { ended: false, d: dInit, sec: (dInit && dInit.minSec) || 0 };
    pauseSleep(650);
    dropFrame();
    let d2 = readPopupDetail();
    if (hasRedJoinButtonQuick(d2) || ((d2.isFudai || d2.looksFudai) && !d2.drawEnded)) {
        let tt = readPopupTimeRetry(d2);
        return { ended: false, d: tt.d, sec: tt.sec };
    }
    return { ended: true, d: d2, sec: 0 };
}

const PRIZE_BLACK_BASE = ["竿包", "杆包", "竿袋", "杆袋", "竿架", "杆架", "支架", "炮台", "抄网", "鱼护",
    "护包", "浮漂", "漂盒", "鱼线", "线组", "主子线", "鱼钩", "饵料", "小药", "钓椅",
    "钓凳", "钓伞", "钓箱", "钓台", "竿稍", "竿梢", "漂座", "铅皮", "八字环", "鱼桶",
    "鱼篓", "毛巾", "手套", "袖套", "帽子", "防晒", "眼镜", "水杯", "头灯", "夜钓灯",
    "鸡蛋", "大米", "白酒", "洗衣液", "雨衣", "雨伞", "坐垫", "椅子", "鱼饵", "窝料", "饵", "钩", "伞", "包"];
const PRIZE_RE = /(钓|鱼|手|台|鲤|鲫|综|大物|战斗|路亚|海|矶|筏|中通|并继|振出|溪流|前打|谷麦|长节|短节|轻量|超轻|高碳|巨物|黑坑|竞技|野钓)(竿|杆)/;

function normalizePrize(t) {
    let s = String(t || "").replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); });
    return s.replace(/[杆笮竽筀]/g, "竿").replace(/[：:，,。.、;；!！?？\-—_~·|\\/()（）\[\]【】"'“”‘’<>]/g, "").replace(/\s+/g, "");
}

function judgePrize(txt) {
    if (!storage.get("onlyTargetPrize", true)) return { ok: true, reason: "未开启过滤" };
    let s = normalizePrize(txt);
    if (!s || s.length < 2) {
        let unk = storage.get("unknownAsTarget", true);
        return { ok: unk, reason: unk ? "空文本按目标" : "空文本跳过" };
    }
    let blacks = PRIZE_BLACK_BASE.slice();
    let extraB = String(storage.get("prizeBlackWords", DEF_BLACK)).split(/[,，\s]+/);
    for (let i = 0; i < extraB.length; i++) { let e = normalizePrize(extraB[i]); if (e) blacks.push(e); }
    let tailAcc = "";
    for (let i = 0; i < blacks.length; i++) {
        let b = blacks[i];
        if (b && s.length >= b.length && s.slice(s.length - b.length) === b && b.length > tailAcc.length) tailAcc = b;
    }
    if (tailAcc) return { ok: false, reason: "结尾配件:" + tailAcc };
    let cleaned = s;
    for (let i = 0; i < blacks.length; i++) if (blacks[i] && cleaned.indexOf(blacks[i]) !== -1) cleaned = cleaned.split(blacks[i]).join("|");
    let whites = String(storage.get("prizeWhiteWords", DEF_WHITE)).split(/[,，\s]+/);
    for (let i = 0; i < whites.length; i++) {
        let w = normalizePrize(whites[i]);
        if (w && cleaned.indexOf(w) !== -1) return { ok: true, reason: "命中:" + whites[i] };
    }
    if (PRIZE_RE.test(cleaned)) return { ok: true, reason: "命中竿类词" };
    if (storage.get("weakRodAsTarget", true) && cleaned.indexOf("竿") !== -1) return { ok: true, reason: "含单字竿" };
    return { ok: false, reason: "未命中白名单" };
}

function clickFanClub(d) {
    if (!d || !d.items) return false;
    for (let i = 0; i < d.items.length; i++) {
        let t = d.items[i].text || "";
        if (t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("加入粉丝团") !== -1) {
            log("自动点击[" + t + "]（消耗1抖币）");
            safeTap(d.items[i].x, d.items[i].y, 1200);
            let sub = ocrRegion(0, Math.floor(H * 0.30), W, Math.floor(H * 0.42), 1.0);
            for (let k = 0; k < sub.length; k++) {
                let st = sub[k].text || "";
                if (st.indexOf("确认") !== -1 || st.indexOf("同意") !== -1 || st.indexOf("立即加入") !== -1) {
                    safeTap(sub[k].x, sub[k].y, 900);
                    break;
                }
            }
            return true;
        }
    }
    return false;
}

function openAndInspectRoom(room, bag, allowJoinNow) {
    if (!bag) bag = findBagIcon(room);
    if (!bag) return false;
    let rp = refineBagPoint(bag);
    if (!rp) {
        log("[" + room.name + "] 候选图标周围洋红不足，跳过误点");
        return false;
    }
    safeTap(rp.x, rp.y, 480);
    dropFrame();
    let d = readPopupDetail();
    if (!d.isFudai && !d.looksFudai && (findJoinButtonByBand() || isFudaiPopupOpen())) {
        pauseSleep(380);
        dropFrame();
        d = readPopupDetail();
    }
    if (!d.isFudai && !d.looksFudai) {
        if (!hasLiveInputQuick() && !isLiveList() && !feedUiHit() && Date.now() - lastBackAt > 2500) {
            lastBackAt = Date.now();
            try { back(); } catch (e) { }
            pauseSleep(750);
        } else {
            closePopup();
        }
        memoCouponX(room, rp.x);
        room.timeGapFailAt = Date.now();
        room.timeGapFailCnt = (room.timeGapFailCnt || 0) + 1;
        log("[" + room.name + "] 开袋后未识别到福袋弹窗（记冷却位置）");
        pauseSleep(700);
        return false;
    }
    if (d.drawEnded) {
        let re = recheckDrawEndedPopup(d);
        d = re.d;
        if (re.ended) {
            room.timeBugUntil = Date.now() + 120000;
            room.endAt = 0; room.endAtSrc = ""; room.isJoined = false; room.bagState = "REVISIT";
            log("[" + room.name + "] 弹窗显示「开奖结束」但仍有袋 → 冷却120秒");
            closePopup();
            return false;
        }
    }
    room.hasBag = true;
    room.bagState = "SEEN";
    room.lastCheckedAt = Date.now();
    let tt = readPopupTimeRetry(d);
    d = tt.d;
    let sec = tt.sec || d.minSec || 0;
    if (sec > 0) {
        let newEnd = Date.now() + sec * 1000;
        if (room.endAt > 0 && Math.abs(newEnd - room.endAt) > 25000) {
            room.prizeOK = null;
            room.isJoined = false;
            room.joinTargetSec = 0;
            room.needFanClub = false;
            room.refreshCnt = 0;
            room.nextJoinTryAt = 0;
        }
        room.endAt = newEnd;
        room.endAtSrc = "popup";
        room.bagKey = room.name + "#" + Math.round(room.endAt / 1000);
        room.needTime = false;
        room.timeGapFailCnt = 0;
        room.timeGapFailAt = 0;
        room.visitPurpose = "";
    } else if (room.endAt <= Date.now()) {
        room.needTime = true;
        room.timeGapFailAt = Date.now();
        room.timeGapFailCnt = (room.timeGapFailCnt || 0) + 1;
    }
    if (d.joinedStrong && !hasRedJoinButtonQuick(d)) {
        room.isJoined = true; room.joinedAt = room.joinedAt || Date.now(); room.prizeOK = true;
        countJoinOnce(room);
        closePopup();
        return true;
    }
    if (d.fanClubBtn) {
        if (storage.get("fanClubMode", "off") === "auto") {
            clickFanClub(d);
            dropFrame();
            let dFc = readPopupDetail();
            if (dFc.joinedStrong && !hasRedJoinButtonQuick(dFc)) {
                room.isJoined = true; room.joinedAt = Date.now(); room.prizeOK = true;
                countJoinOnce(room); closePopup(); return true;
            }
            if (dFc.isFudai || dFc.looksFudai) d = dFc;
        } else if (!d.hasCommentBtn) {
            room.needFanClub = true; room.prizeOK = false; room.prizeText = "需粉丝团";
            closePopup();
            return false;
        }
    }
    if (room.prizeOK === null) {
        let j = judgePrize(d.prizeText || d.full);
        room.prizeOK = j.ok;
        room.prizeText = d.prizeText.slice(0, 20);
        log("[" + room.name + "] 奖品" + (j.ok ? "✅" : "❌") + " " + j.reason + " | 剩 " + (sec ? fmtSec(sec) : "未知"));
        if (!j.ok) { closePopup(); return false; }
    }
    let rem = room.endAt > Date.now() ? (room.endAt - Date.now()) / 1000 : -1;
    let winTarget = room.joinTargetSec || (function () {
        let a = cfgNum("joinMinSec", 25, 10, 120), b = cfgNum("joinMaxSec", 50, 12, 120);
        if (a > b) { let t = a; a = b; b = t; }
        room.joinTargetSec = random(a, b);
        return room.joinTargetSec;
    })();
    if (allowJoinNow && rem > 0 && rem <= winTarget + 3 && !room.isJoined && Date.now() >= (room.nextJoinTryAt || 0)) {
        return clickAndConfirmJoin(room, d);
    }
    closePopup();
    return true;
}

function tapJoinFast(x, y) {
    let tx = Math.max(8, Math.min(W - 8, Math.floor(x) + random(-4, 4)));
    let ty = Math.max(8, Math.min(H - 8, Math.floor(y) + random(-4, 4)));
    try { press(tx, ty, random(42, 72)); } catch (e) { }
    dropFrame();
    pauseSleep(260);
}

function readJoinStateFast(btnY) {
    let cy = (btnY > 0) ? btnY : Math.floor(H * C.joinBtnY);
    let top = Math.max(Math.floor(H * C.popupTop), Math.floor(cy - H * 0.075));
    let bot = Math.min(H - 2, Math.floor(cy + H * 0.080));
    let items = ocrRegion(0, top, W, Math.max(80, bot - top), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += (items[i].text || "") + " ";
    full = full.replace(/[\s\u00a0\u3000]+/g, "");
    let todo = /(未达成|去完成|立即参与)/.test(full);
    let strong = /(任务已完成|请勿离开直播间|参与成功|已参与抽奖|失去抽奖资格)/.test(full);
    let btn = /(一键发表评论|发表评论)/.test(full);
    return { text: full, todo: todo, strong: strong, btn: btn };
}

function clickAndConfirmJoin(room, dPre) {
    act("报名 " + room.name.slice(0, 5), 0);
    for (let attempt = 1; attempt <= 2; attempt++) {
        let d = (attempt === 1 && dPre) ? dPre : null;
        if (!d) {
            let b = findBagIcon(room);
            if (!b) break;
            let rp = refineBagPoint(b) || b;
            safeTap(rp.x, rp.y, 460);
            d = readPopupDetail();
        }
        if (!d || (!d.isFudai && !d.looksFudai)) { closePopup(); continue; }
        if (d.joinedStrong && !hasRedJoinButtonQuick(d)) {
            room.isJoined = true; room.joinedAt = Date.now();
            countJoinOnce(room); closePopup();
            act("报名成功", 1); return true;
        }
        let minY = Math.floor(H * 0.82), maxY = Math.floor(H * 0.96), node = null;
        try {
            node = textContains("一键发表评论").boundsInside(0, minY, W, maxY).findOne(45) ||
                textContains("一键评论").boundsInside(0, minY, W, maxY).findOne(25);
        } catch (e) { }
        let band = findJoinButtonByBand();
        let btnY = (d.joinBtn && d.joinBtn.y >= minY) ? d.joinBtn.y : (band ? band.y : Math.floor(H * C.joinBtnY));
        if (node) { let bnd = node.bounds(); btnY = bnd.centerY(); tapJoinFast(bnd.centerX(), btnY); }
        else if (d.joinBtn && d.joinBtn.y >= minY) { btnY = band ? band.y : d.joinBtn.y; tapJoinFast(W * 0.5, btnY); }
        else if (band) tapJoinFast(band.x, band.y);
        else tapJoinFast(W * 0.5, H * C.joinBtnY);

        pauseSleep(cfgNum("joinConfirmMs", 400, 180, 1200));
        dropFrame();
        let band1 = findJoinButtonByBand();
        let nBtn = null, nDone = null, nTodo = null, nModal = null;
        try {
            nBtn = textContains("一键发表评论").findOnce() || textContains("一键评论").findOnce();
            nDone = textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, H).findOnce() ||
                textContains("请勿离开直播间").findOnce() || textContains("已参与抽奖").findOnce();
            nTodo = textContains("未达成").boundsInside(0, Math.floor(H * 0.45), W, H).findOnce();
            nModal = textContains("超级福袋").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.70)).findOnce();
        } catch (e) { }
        if (!band1 && !nBtn && !nDone && !nTodo && !nModal && hasLiveInputQuick()) {
            room.isJoined = true; room.joinedAt = Date.now();
            countJoinOnce(room); act("报名成功", 1); return true;
        }
        if (nDone && !nTodo && !band1 && !nBtn) {
            room.isJoined = true; room.joinedAt = Date.now();
            countJoinOnce(room); closePopup(); act("报名成功", 1); return true;
        }
        let s1 = readJoinStateFast(btnY);
        band1 = findJoinButtonByBand();
        if (!s1.todo && !s1.btn && !band1) {
            room.isJoined = true; room.joinedAt = Date.now();
            countJoinOnce(room);
            if (s1.strong || nDone || nModal) closePopup();
            act("报名成功", 1); return true;
        }
        if (s1.todo || s1.btn || band1) {
            pauseSleep(260);
            dropFrame();
            let s1b = readJoinStateFast(btnY);
            band1 = findJoinButtonByBand();
            if (!s1b.todo && !s1b.btn && !band1) {
                room.isJoined = true; room.joinedAt = Date.now();
                countJoinOnce(room);
                if (s1b.strong || isFudaiPopupOpen()) closePopup();
                act("报名成功", 1); return true;
            }
            if ((s1b.todo || s1b.btn || band1) && !hasLiveInputQuick()) {
                tapJoinFast(band1 ? band1.x : W * 0.5, band1 ? band1.y : btnY);
                pauseSleep(420);
                dropFrame();
                let s2 = readJoinStateFast(band1 ? band1.y : btnY);
                let band2 = findJoinButtonByBand();
                if (!s2.todo && !band2) {
                    room.isJoined = true; room.joinedAt = Date.now();
                    countJoinOnce(room);
                    if (s2.strong || isFudaiPopupOpen()) closePopup();
                    act("报名成功", 1); return true;
                }
            }
        }
        closePopup();
        pauseSleep(350);
    }
    room.joinFailedAt = Date.now();
    let remJ = room.endAt > Date.now() ? (room.endAt - Date.now()) / 1000 : 60;
    room.nextJoinTryAt = Date.now() + (remJ <= 35 ? 10000 : 25000);
    room.flowCount = (room.flowCount || 0) + 1;
    act("报名未成", -1);
    return false;
}

function countJoinOnce(room) {
    let k = room.bagKey || (room.name + "#" + Math.round((room.endAt || Date.now()) / 1000));
    if (room.countedBagKey === k) return;
    room.countedBagKey = k;
    let n = (parseInt(storage.get("joinCount", 0), 10) || 0) + 1;
    storage.put("joinCount", n);
    refreshStatUI();
    log("✅ 已报名 [" + room.name + "]（累计 " + n + "）");
}

// ==================== 6. 开奖结算 / 锁房 / 刷新 ====================

function findPinkButtonRow() {
    let f = getFrame(250);
    if (!f) return null;
    for (let y = Math.floor(H * 0.54); y <= Math.floor(H * 0.715); y += 6) {
        let hit = 0;
        for (let xi = 0; xi < 6; xi++) {
            try {
                let c = f.pixel(Math.floor(W * (0.30 + xi * 0.08)), y);
                let r = colors.red(c), g = colors.green(c), b = colors.blue(c);
                let coral = (r >= 190 && g <= 135 && b >= 65 && (r - g) >= 75);
                let purple = (b >= 175 && g <= 145 && r >= 135 && (b - g) >= 45);
                if (coral || purple) hit++;
            } catch (e) { }
        }
        if (hit >= 4) return { x: Math.floor(W * 0.5), y: y };
    }
    return null;
}

function handleResult(room, force) {
    if (!room) return "NONE";
    let now = Date.now();
    if (!force && (room.endAt <= 0 || now > room.endAt + 90000)) return "NONE";
    let knowNode = null;
    try { knowNode = textContains("我知道了").boundsInside(0, Math.floor(H * 0.2), W, Math.floor(H * 0.85)).findOne(30); } catch (e) { }
    let pinkRow = findPinkButtonRow();
    if (!force && !knowNode && !pinkRow) return "NONE";

    let items = ocrRegion(0, Math.floor(H * C.resultTop), W, Math.floor(H * C.resultH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    full = full.replace(/\s+/g, "");

    let isWin = /(填写地址|收货地址|去填写)/.test(full) || (/立即领取/.test(full) && /(中奖|恭喜|福袋)/.test(full));
    let isCoupon = !isWin && /(领取并使用|去使用|满减|优惠券|红包)/.test(full) && /(恭喜|获得|去使用|领取并使用)/.test(full);
    let isLose = /(未中奖|好运在路上|没有中奖|谢谢参与|差一点|等1人抽中)/.test(full);
    if (!isWin && !isCoupon && !isLose && !knowNode) return "NONE";

    if (isWin) {
        let k = room.bagKey || (room.name + "#" + Math.round((room.endAt || now) / 1000));
        if (room.winBagKey !== k) {
            room.winBagKey = k;
            let wn = (parseInt(storage.get("winCount", 0), 10) || 0) + 1;
            storage.put("winCount", wn);
            refreshStatUI();
            log("🎉🎉 中奖啦！[" + room.name + "] 累计 " + wn + " 次（请24小时内去消息填地址）");
            try { device.vibrate(800); } catch (e) { }
            try {
                let sc = captureScreen();
                if (sc) { files.ensureDir("/sdcard/DeepSeekFudai/shots/"); images.save(sc, "/sdcard/DeepSeekFudai/shots/win_" + Date.now() + ".png"); sc.recycle(); }
            } catch (e) { }
        }
    } else if (isCoupon) {
        log("[" + room.name + "] 中了安慰券，只点底部X关闭");
    } else {
        log("[" + room.name + "] 本轮未中奖");
    }

    // 关结果窗：我知道了直接点；券窗只点按钮下方圆圈 X (约 +0.145H 或 0.816H)
    if (!isCoupon && knowNode) {
        let kb = knowNode.bounds();
        safeTap(kb.centerX(), kb.centerY(), 250);
    } else {
        let closeY = pinkRow ? Math.min(Math.floor(H * 0.88), pinkRow.y + Math.floor(H * 0.145)) : Math.floor(H * 0.816);
        safeTap(W * 0.5, closeY, 250);
        if (findPinkButtonRow()) safeTap(W * 0.5, H * 0.25, 250);
    }
    return isWin ? "WIN" : (isCoupon ? "COUPON" : "LOSE");
}

function resetRoomBag(room) {
    room.bagKey = ""; room.endAt = 0; room.endAtSrc = "";
    room.joinTargetSec = 0; room.prizeOK = null; room.prizeText = "";
    room.isJoined = false; room.joinedAt = 0; room.flowCount = 0;
    room.bagState = "REVISIT"; room.noneUntil = Date.now() + 45000;
}

function slideAwayAndBack(room) {
    let before = readTitle() || room.name;
    let pct = swipePctCfg(), edgePct = cfgNum("edgeSwipePct", 30, 20, 45);
    let dirs = [1, -1], movedDir = 0, movedPct = pct;
    for (let i = 0; i < dirs.length; i++) {
        swipePct(dirs[i], pct);
        pauseSleep(850);
        let nm = readTitle();
        if (nm && !sameShop(nm, before)) { movedDir = dirs[i]; movedPct = pct; break; }
    }
    if (!movedDir) {
        log("[" + room.name + "] 15~18% 滑不动，改用 " + edgePct + "% 冲出关注流再回来");
        for (let i = 0; i < dirs.length; i++) {
            swipePct(dirs[i], edgePct);
            pauseSleep(900);
            let nm = readTitle();
            if (nm && !sameShop(nm, before)) { movedDir = dirs[i]; movedPct = edgePct; break; }
        }
    }
    if (!movedDir) return false;
    pauseSleep(400);
    for (let k = 0; k < 3; k++) {
        swipePct(-movedDir, movedPct);
        pauseSleep(850);
        let bk = readTitle();
        if (bk && sameShop(bk, room.name)) return true;
    }
    return enterFromListByName(room.name);
}

function postDrawRefresh(room) {
    let other = earliestOtherActiveTarget(room);
    let urgentLim = Math.max(cfgNum("rushDrawSec", 75, 20, 120) + 10, 85);
    if (other && (other.endAt - Date.now()) / 1000 <= urgentLim) {
        log("[" + room.name + "] 另一目标房剩 " + fmtSec((other.endAt - Date.now()) / 1000) + " → 不等新袋，直接赶去");
        return false;
    }
    let waitSec = cfgNum("newBagWaitSec", 16, 5, 60);
    let t0 = Date.now();
    while (Date.now() - t0 < waitSec * 1000) {
        waitIfPaused();
        if (manualReq || !isRunning || isEndedPageFast()) return false;
        let o2 = earliestOtherActiveTarget(room);
        if (o2 && (o2.endAt - Date.now()) / 1000 <= urgentLim) return false;
        if (findBagIcon()) {
            log("[" + room.name + "] 原地刷出新袋");
            return true;
        }
        pauseSleep(550);
    }
    // 2房模式若另一间有已知袋且 <= 120 秒或待查，不等16秒强刷，直接去另一间
    if (other && (other.endAt - Date.now()) / 1000 <= 120) return false;
    if (activeTargetCount() >= 2 && pickTimeGapRoom(room)) return false;

    if ((room.refreshCnt || 0) < 2) {
        room.refreshCnt = (room.refreshCnt || 0) + 1;
        log("[" + room.name + "] 等了 " + waitSec + " 秒没出新袋，强刷第 " + room.refreshCnt + " 次");
        if (slideAwayAndBack(room)) {
            let b = waitBagInRoom(room, 16000);
            if (b) return true;
        }
    }
    return false;
}

function lockUntilDraw(room) {
    let remInit = room.endAt > Date.now() ? (room.endAt - Date.now()) / 1000 : 0;
    log("🔒 锁房等开奖 [" + room.name + "] 剩 " + fmtSec(remInit));
    act("锁房等开奖 " + room.name.slice(0, 5), 0);
    let deadline = (room.endAt > Date.now() ? room.endAt : Date.now() + 60000) + 45000;
    while (Date.now() < deadline && isRunning) {
        waitIfPaused();
        if (manualReq) return "MANUAL";
        if (isEndedPageFast()) { markRoomClosed(room); return "CLOSED"; }
        let r = handleResult(room, false);
        if (r !== "NONE") {
            resetRoomBag(room);
            room.refreshCnt = 0;
            postDrawRefresh(room);
            return "DREW";
        }
        humanLike(room);
        pauseSleepManual(800);
    }
    resetRoomBag(room);
    room.noneUntil = Date.now() + 30000;
    return "TIMEOUT";
}

function humanLike(room) {
    if (!storage.get("randomLike", true)) return;
    if (room && room.endAt > 0 && (room.endAt - Date.now()) <= 6000) return;
    if (Date.now() - lastLikeAt < random(6500, 14000)) return;
    lastLikeAt = Date.now();
    if (isFudaiPopupOpen() || !hasLiveInputQuick()) return;
    let cnt = random(1, 3);
    for (let i = 0; i < cnt; i++) {
        try { press(Math.floor(W * 0.52) + random(-35, 35), Math.floor(H * 0.48) + random(-35, 35), random(35, 65)); } catch (e) { }
        sleep(random(90, 150));
    }
}

// ==================== 7. 极简导航：流内滑动 + 列表按名直进 ====================

function backToLiveList() {
    if (isLiveList()) return true;
    for (let i = 0; i < 3; i++) {
        if (isFudaiPopupOpen()) closePopup();
        if (Date.now() - lastBackAt > 2200) {
            lastBackAt = Date.now();
            try { back(); } catch (e) { }
            pauseSleep(1000);
        } else {
            pauseSleep(700);
        }
        if (isLiveList()) return true;
        if (feedUiHit()) {
            try {
                let n = textContains("直播").boundsInside(0, 0, W, Math.floor(H * 0.35)).findOne(80);
                if (n) { let b = n.bounds(); safeTap(b.centerX(), b.centerY(), 1100); }
            } catch (e) { }
            if (isLiveList()) return true;
        }
    }
    return isLiveList();
}

function enterFromListByName(targetName) {
    if (!backToLiveList()) return false;
    // 滚回列表顶
    for (let s = 0; s < 3; s++) {
        try { if (textContains("直播中").boundsInside(0, 0, Math.floor(W * 0.5), Math.floor(H * 0.20)).findOne(40)) break; } catch (e) { }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.35), Math.floor(W * 0.5), Math.floor(H * 0.72), 450);
        pauseSleep(650);
    }
    let kw = cleanName(targetName).slice(0, 2) || String(targetName).slice(0, 2);
    for (let page = 0; page < 7; page++) {
        try {
            let nodes = textContains(kw).find();
            if (nodes && nodes.length) {
                for (let i = 0; i < nodes.length; i++) {
                    let t = ""; try { t = (nodes[i].text() || "") + " " + (nodes[i].desc() || ""); } catch (e) { continue; }
                    if (!sameShop(t, targetName) && !roomMatchesKeyword(t, targetName)) continue;
                    let b = nodes[i].bounds();
                    safeTap(b.centerX() < W * 0.5 ? W * 0.25 : W * 0.75, Math.max(H * 0.18, b.centerY() - 50), 1200);
                    if (!isLiveList()) { lastNavAt = Date.now(); return true; }
                }
            }
        } catch (e) { }
        let items = ocrRegion(0, Math.floor(H * C.listTop), W, Math.floor(H * C.listH), 1.0);
        for (let i = 0; i < items.length; i++) {
            if (sameShop(items[i].text, targetName) || roomMatchesKeyword(items[i].text, targetName)) {
                safeTap(items[i].x < W * 0.5 ? W * 0.25 : W * 0.75, Math.max(H * 0.18, items[i].y - 50), 1200);
                if (!isLiveList()) { lastNavAt = Date.now(); return true; }
            }
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 750);
        pauseSleep(800);
    }
    return false;
}

function enterFirstLiveCard() {
    if (!backToLiveList()) return false;
    let pts = [[0.25, 0.32], [0.75, 0.32], [0.25, 0.55]];
    for (let i = 0; i < pts.length; i++) {
        safeTap(W * pts[i][0], H * pts[i][1], 1300);
        if (!isLiveList()) { lastNavAt = Date.now(); return true; }
    }
    return false;
}

function travelToTarget(targetName) {
    let here = readTitle();
    if (here && sameShop(here, targetName)) return true;
    act("前往 " + targetName.slice(0, 5), 0);
    let ti = indexInOrder(targetName), hi = here ? indexInOrder(here) : curPos;
    let d = (ti !== -1 && hi !== -1 && ti !== hi) ? (ti > hi ? 1 : -1) : 1;
    let steps = (ti !== -1 && hi !== -1) ? Math.min(8, Math.abs(ti - hi) + 1) : 4;
    for (let s = 0; s < steps; s++) {
        waitIfPaused();
        swipePct(d, swipePctCfg());
        pauseSleep(1150);
        if (isEndedPageFast() || isLiveList() || feedUiHit()) break;
        let nm = readTitle();
        if (!nm || (here && sameShop(nm, here))) {
            pauseSleep(450);
            dropFrame();
            nm = readTitle();
        }
        if (nm) {
            if (here && sameShop(nm, here)) break; // 复查仍未动=到边界
            syncOrder(nm, d);
            if (sameShop(nm, targetName)) { lastArriveAt = Date.now(); act("到达 " + nm.slice(0, 5), 1); return true; }
            here = nm;
        }
    }
    // 滑不过去/顺序变了 → 退列表按店名直进
    log("流内未滑到「" + targetName.slice(0, 6) + "」，改从列表按名直进");
    if (enterFromListByName(targetName)) {
        let nm2 = readTitle() || targetName;
        syncOrder(nm2, 1);
        lastArriveAt = Date.now();
        act("到达 " + nm2.slice(0, 5), 1);
        return true;
    }
    act("未到达 " + targetName.slice(0, 5), -1);
    return false;
}

function markRoomClosed(room) {
    if (!room || room.closed) return;
    room.closed = true; room.endAt = 0; room.isJoined = false; room.bagState = "CLOSED";
    log("[" + room.name + "] 已下播");
    if (activeTargetCount() === 0 && targetOrderRooms().length > 0) {
        stopReason = "目标直播间已全部下播";
        if (storage.get("noRoomHome", true)) pendingHome = true;
    }
}

// ==================== 8. 1分钟版两房轮换调度器 ====================

function earliestOtherActiveTarget(exceptRoom) {
    let now = Date.now(), best = null;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (exceptRoom && sameShop(r.name, exceptRoom.name)) continue;
        if (r.prizeOK === false || !r.endAt || r.endAt <= now + 5000) continue;
        if (!best || r.endAt < best.endAt) best = r;
    }
    return best;
}

function pickTimeGapRoom(cur) {
    let now = Date.now(), best = null, bestScore = -1e9;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r || !isActiveTarget(r)) continue;
        if (cur && sameShop(r.name, cur.name)) continue;
        if (now < (r.timeBugUntil || 0) || now < (r.navFailUntil || 0)) continue;
        if (r.endAt > now + 8000 || r.prizeOK === false || r.noneUntil > now) continue;
        let cool = (r.timeGapFailCnt >= 3 && r.bagState !== "SEEN") ? 240000 : 50000;
        if (r.timeGapFailAt && (now - r.timeGapFailAt) < cool) continue;
        if (now - (r.lastCheckedAt || 0) < 20000) continue;
        let sc = (r.bagState === "UNKNOWN" || r.bagState === "REVISIT" ? 1000 : 0) + (now - (r.lastCheckedAt || 0)) / 1000;
        if (sc > bestScore) { bestScore = sc; best = r; }
    }
    return best;
}

function chooseNext(cur) {
    let now = Date.now();
    let rushSec = cfgNum("rushDrawSec", 75, 20, 120);
    let joinMax = cfgNum("joinMaxSec", 50, 12, 120);
    let stayNearSec = Math.max(joinMax + 15, 70);
    let rescanMarginSec = Math.max(rushSec + 20, 95);
    let curIsTarget = !!(cur && isActiveTarget(cur));

    // 0) 已报名死守
    if (curIsTarget && cur.isJoined && cur.endAt > now - 15000) {
        return { action: "STAY", room: cur, rem: cur.endAt > now ? (cur.endAt - now) / 1000 : 0, why: "已报死守" };
    }
    // 1) 别房即将进窗口 / 开奖（<= rushSec）且严格早于本房
    let curRem = (curIsTarget && cur.endAt > now && cur.prizeOK !== false) ? (cur.endAt - now) / 1000 : 99999;
    if (curRem > rushSec) {
        let other = earliestOtherActiveTarget(cur);
        if (other) {
            let remO = (other.endAt - now) / 1000;
            if (remO <= rushSec && remO < curRem - 1 && remO >= 18 && now >= (other.navFailUntil || 0)) {
                return { action: "GO", room: other, rem: remO, why: "赶开奖" };
            }
        }
    }
    // 1b) 专程去「登记时间」或刚进房 4 秒内未拿到时间：绝不在 5 秒内滑走
    if (curIsTarget && !(cur.endAt > now + 8000) && cur.prizeOK !== false && now >= (cur.timeBugUntil || 0)) {
        let inTimeGap = cur.visitPurpose === "timegap" && (now - (cur.timeGapTriedAt || 0)) < cfgNum("enterWaitSec", 16, 12, 30) * 1000;
        let justArrived = lastArriveAt > 0 && (now - lastArriveAt) < 4000;
        if (inTimeGap || justArrived) {
            return { action: "STAY", room: cur, rem: 0, why: "登记时间" };
        }
    }
    // 2) 本房已进 <= 70秒近窗口
    if (curIsTarget && !cur.isJoined && cur.prizeOK !== false && cur.endAt > now && (cur.endAt - now) <= stayNearSec * 1000) {
        return { action: "STAY", room: cur, rem: (cur.endAt - now) / 1000, why: "等窗口" };
    }
    if (cur && now < manualHoldUntil) {
        return { action: "STAY", room: cur, rem: curRem < 90000 ? curRem : 0, why: "手动值守" };
    }
    // 3) 当前房余量充裕时，主动去扫「未知 / 待回访」目标房
    if (storage.get("rescanUnknown", true) && curRem > rescanMarginSec) {
        let gap = pickTimeGapRoom(cur);
        if (gap) return { action: "GO", room: gap, rem: 0, why: "登记时间" };
    }
    // 4) 所有已知目标房比较剩余时间：永远切去更短的那一间！
    let cands = [], curCand = null;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r) || r.isJoined || r.prizeOK !== true) continue;
        if (now < (r.timeBugUntil || 0) || now < (r.navFailUntil || 0) || now < (r.nextJoinTryAt || 0)) continue;
        if (!r.endAt || r.endAt <= now + 8000) continue;
        let rem = (r.endAt - now) / 1000;
        let isCur = cur && sameShop(r.name, cur.name);
        if (!isCur && rem < 20) continue;
        let item = { room: r, rem: rem, isCur: isCur };
        cands.push(item);
        if (isCur) curCand = item;
    }
    if (cands.length > 0) {
        cands.sort(function (a, b) { return a.rem - b.rem; });
        let b = cands[0];
        if (b.isCur) return { action: "STAY", room: b.room, rem: b.rem, why: "等窗口" };
        if (curCand && (curCand.rem - b.rem) < 12) return { action: "STAY", room: curCand.room, rem: curCand.rem, why: "等窗口" };
        return { action: "GO", room: b.room, rem: b.rem, why: "去更短房" };
    }
    return { action: "IDLE", room: cur, rem: 0, why: "待机" };
}

// ==================== 9. 悬浮窗与手动「选 / 验 / 自」 ====================

function requestManual(cmd) {
    if (!isRunning) { toast("未启动"); return; }
    if (isPaused) { isPaused = false; toast("已恢复"); }
    manualReq = cmd; manualReqAt = Date.now();
}

function doManualSelect() {
    manualBusy = true;
    try {
        let here = readTitle();
        if (!here) { toast("请先进直播间再点「选」"); return false; }
        if (indexInOrder(here) === -1) syncOrder(here, 1);
        let r = getOrCreateRoom(here, curPos);
        if (isTargetSlot(r) && !r.closed) {
            r.isTarget = false; r.manualTarget = false; r.manualExclude = true; r.pinnedTarget = false;
            toast("已移出目标：" + here.slice(0, 5));
            return true;
        }
        let cap = maxTargetCount(), rep = "";
        while (activeTargetCount() >= cap) {
            let list = activeTargets(), victim = null, bestPri = -1e9;
            for (let i = 0; i < list.length; i++) {
                let c = list[i];
                if (sameShop(c.name, r.name)) continue;
                let pri = (!c.isJoined ? 100000 : 0) + (!c.pinnedTarget && !c.manualSelectAt ? 10000 : (!c.manualSelectAt ? 5000 : 0)) + (Date.now() - (c.manualSelectAt || 0)) / 1000;
                if (pri > bestPri) { bestPri = pri; victim = c; }
            }
            if (!victim) break;
            victim.isTarget = false; victim.manualTarget = false; victim.manualExclude = true; victim.pinnedTarget = false;
            rep = victim.name;
        }
        r.closed = false; r.isTarget = true; r.manualTarget = true; r.manualExclude = false;
        r.pinnedTarget = true; r.manualSelectAt = Date.now(); r.noneUntil = 0; r.navFailUntil = 0;
        manualHoldUntil = Date.now() + 8000;
        toast("设为目标：" + r.name.slice(0, 5) + (rep ? "(替" + rep.slice(0, 4) + ")" : ""));
        return true;
    } finally { manualBusy = false; }
}

function doManualVerify(room) {
    manualBusy = true;
    try {
        if (!room) return;
        let b = findBagIcon();
        if (isFudaiPopupOpen()) {
            let d = readPopupDetail();
            if (d.isFudai && d.minSec > 0) {
                room.endAt = Date.now() + d.minSec * 1000;
                room.endAtSrc = "popup"; room.prizeOK = true;
                if (d.joinedStrong && !d.hasRedBtn) room.isJoined = true;
                toast("已校时 " + fmtSec(d.minSec));
            }
        } else if (b) {
            openAndInspectRoom(room, b, false);
            toast(room.endAt > Date.now() ? "已校时 " + fmtSec((room.endAt - Date.now()) / 1000) : "未读出时间");
        } else {
            toast("没看到福袋");
        }
        manualHoldUntil = Date.now() + 8000;
    } finally { manualBusy = false; }
}

function renderFloaty() {
    if (!floatWindow) return;
    let now = Date.now(), lines = [], colorsArr = [], src = targetOrderRooms();
    let activeTotal = 0, joinedN = 0;
    for (let i = 0; i < src.length && i < 6; i++) {
        let r = src[i], isHere = curName && sameShop(r.name, curName);
        let nm = cleanName(r.name).slice(0, 9);
        let s = (isHere ? "▶" : "") + (i + 1) + "." + nm;
        if (r.closed) { lines.push(s + " 已下播"); colorsArr.push("#9E9E9E"); continue; }
        activeTotal++;
        if (r.isJoined && r.endAt > now) { joinedN++; s += " " + fmtSec((r.endAt - now) / 1000) + "已报"; }
        else if (r.endAt > now) s += " " + fmtSec((r.endAt - now) / 1000) + (r.prizeOK === true ? "✔" : (r.prizeOK === false ? "✘" : "?"));
        else if (r.bagState === "REVISIT") s += " 待回访";
        else if (r.bagState === "NONE") s += " 无";
        else s += " 未知";
        lines.push(s); colorsArr.push("#FFFFFF");
    }
    let joinedAll = parseInt(storage.get("joinCount", 0), 10) || 0;
    let winAll = parseInt(storage.get("winCount", 0), 10) || 0;
    let bottom = isPaused ? "已暂停" : ("报" + joinedN + "/" + activeTotal + " 中" + winAll + " 抢" + joinedAll);
    let onList = listPageQuick();
    if (onList !== floatyAtTop && !floatyHidden) {
        floatyAtTop = onList;
        try { ui.run(function () { if (floatWindow) floatWindow.setPosition(Math.floor(W * 0.674), Math.floor(H * (onList ? 0.098 : 0.20))); }); } catch (e) { }
    }
    let fold = floatyFolded || onList;
    ui.run(function () {
        try {
            if (!floatWindow) return;
            floatWindow.fwTitle.setText(fold ? ("简版 " + (actCur.text || "").slice(0, 6) + " ▾") : "1分钟-简 ▴");
            let vs = [floatWindow.fwL0, floatWindow.fwL1, floatWindow.fwL2, floatWindow.fwL3, floatWindow.fwL4, floatWindow.fwL5];
            for (let i = 0; i < vs.length; i++) {
                if (!fold && i < lines.length) {
                    vs[i].setText(lines[i]); vs[i].setVisibility(0);
                    try { vs[i].setTextColor(colors.parseColor(colorsArr[i])); } catch (e) { }
                } else { vs[i].setText(""); vs[i].setVisibility(8); }
            }
            floatWindow.fwAct.setVisibility(fold || !actCur.text ? 8 : 0);
            if (!fold && actCur.text) floatWindow.fwAct.setText((actCur.ok > 0 ? "✅ " : (actCur.ok < 0 ? "⛔ " : "▶ ")) + actCur.text.slice(0, 14));
            floatWindow.fwStat.setVisibility(fold ? 8 : 0);
            if (!fold) floatWindow.fwStat.setText(bottom);
        } catch (e) { }
    });
}
function listPageQuick() {
    try { return !!textContains("正在直播").boundsInside(0, 0, W, Math.floor(H * 0.16)).findOne(15); } catch (e) { return false; }
}

function initFloaty() {
    try {
        floatWindow = floaty.rawWindow(
            <frame bg="#CC000000" padding="3 2" cornerRadius="6dp">
                <vertical w="108dp">
                    <text id="fwTitle" text="1分钟-简 ▴" textColor="#7FD1FF" textSize="7.5sp" textStyle="bold" maxLines="1" ellipsize="end"/>
                    <view bg="#44FFFFFF" h="1px" w="*" margin="0 1.5dp"/>
                    <text id="fwL0" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end"/>
                    <text id="fwL1" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" visibility="gone"/>
                    <text id="fwL2" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" visibility="gone"/>
                    <text id="fwL3" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" visibility="gone"/>
                    <text id="fwL4" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" visibility="gone"/>
                    <text id="fwL5" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" visibility="gone"/>
                    <view bg="#44FFFFFF" h="1px" w="*" margin="0 1.5dp"/>
                    <text id="fwAct" text="▶ 待机" textColor="#FFD54F" textSize="6.5sp" maxLines="1" ellipsize="end"/>
                    <text id="fwStat" text="报0/0 中0 抢0" textColor="#FFD700" textSize="6.5sp" maxLines="1" ellipsize="end"/>
                    <horizontal gravity="center_vertical" marginTop="1.5dp">
                        <text id="fwPrevBtn" text="上" bg="#1E5AA8" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwNextBtn" text="下" bg="#1E5AA8" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwVerifyBtn" text="验" bg="#00695C" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwAutoBtn" text="自" bg="#5E35B1" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" h="11dp" w="0dp" layout_weight="1"/>
                    </horizontal>
                    <horizontal gravity="center_vertical" marginTop="1dp">
                        <text id="fwSelectBtn" text="选" bg="#2E7D32" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwResyncBtn" text="序" bg="#00838F" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwPauseBtn" text="暂停" bg="#E68A00" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" h="11dp" w="0dp" layout_weight="1.15" marginRight="1dp"/>
                        <text id="fwStopBtn" text="结束" bg="#D93025" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" h="11dp" w="0dp" layout_weight="1.15"/>
                    </horizontal>
                </vertical>
            </frame>
        );
        floatWindow.setPosition(Math.floor(W * 0.676), Math.floor(H * 0.20));
        floatWindow.setTouchable(true);
        floatWindow.fwTitle.on("click", function () { floatyFolded = !floatyFolded; threads.start(renderFloaty); });
        floatWindow.fwPauseBtn.on("click", function () { isPaused = !isPaused; floatWindow.fwPauseBtn.setText(isPaused ? "继续" : "暂停"); toast(isPaused ? "已暂停" : "已继续"); });
        floatWindow.fwStopBtn.on("click", function () { manualReq = ""; isPaused = false; threads.start(stopAll); });
        floatWindow.fwPrevBtn.on("click", function () { requestManual("prev"); });
        floatWindow.fwNextBtn.on("click", function () { requestManual("next"); });
        floatWindow.fwVerifyBtn.on("click", function () { requestManual("verify"); });
        floatWindow.fwAutoBtn.on("click", function () { requestManual("auto"); });
        floatWindow.fwSelectBtn.on("click", function () { requestManual("select"); });
        floatWindow.fwResyncBtn.on("click", function () { requestManual("resync"); });
        tickerOn = true;
        threads.start(function () { while (tickerOn) { try { renderFloaty(); } catch (e) { } sleep(1000); } });
    } catch (e) { floatWindow = null; }
}

// ==================== 10. 开局巡查与主循环 ====================

function inspectCurrentTargetOnce(r) {
    if (!r || !isActiveTarget(r)) return;
    let bag = waitBagInRoom(r, 16000);
    if (bag) {
        lastFoundBagAt = Date.now();
        openAndInspectRoom(r, bag, false);
        // 若刚进房看到袋但首次开窗没读出倒计时（过渡帧/延迟渲染），原地再给 1 秒重读一次，防止带着 endAt=0 立刻滑走
        if (!(r.endAt > Date.now() + 5000) && r.prizeOK !== false && Date.now() >= (r.timeBugUntil || 0)) {
            pauseSleep(1000);
            dropFrame();
            let b2 = findBagIcon(r);
            if (b2) openAndInspectRoom(r, b2, false);
        }
        if (!(r.endAt > Date.now())) log("[" + r.name + "] 本轮未读出倒计时 (prizeOK=" + r.prizeOK + ")");
    } else {
        r.lastCheckedAt = Date.now();
        r.bagState = "UNKNOWN";
        log("[" + r.name + "] 巡查未看到福袋，先记「未知」");
    }
}

function discoverTargets() {
    let cap = maxTargetCount(), scanCap = hasTargetFilter() ? Math.max(12, cap * 5) : cap;
    if (isLiveList()) {
        let entered = false, kws = getTargetKeywords();
        for (let i = 0; i < kws.length; i++) { if (enterFromListByName(kws[i])) { entered = true; break; } }
        if (!entered) enterFirstLiveCard();
        pauseSleep(1400);
    }
    let t0 = readTitle();
    if (t0) {
        syncOrder(t0, 1);
        let r0 = getOrCreateRoom(t0, curPos);
        if (!hasTargetFilter()) { r0.isTarget = true; r0.pinnedTarget = true; }
        log("起始房间：" + t0);
        // 就地先读当前房，避免“刚启动就滑走再滑回来”的反复折返
        if (isActiveTarget(r0)) inspectCurrentTargetOnce(r0);
    }
    // 1) 向下找其余目标房（就地顺带读袋）
    for (let s = 0; s < scanCap && !allKeywordsMatched() && isRunning; s++) {
        let before = readTitle() || curName;
        swipePct(1, swipePctCfg());
        pauseSleep(1150);
        if (isEndedPageFast() || isLiveList() || feedUiHit()) { patrolTailAt = Date.now(); break; }
        let nm = readTitle();
        if (!nm || (before && sameShop(nm, before))) {
            pauseSleep(450); dropFrame(); nm = readTitle();
        }
        if (!nm || (before && sameShop(nm, before))) { patrolTailAt = Date.now(); break; }
        syncOrder(nm, 1);
        lastArriveAt = Date.now();
        let rNew = getOrCreateRoom(nm, curPos);
        if (isActiveTarget(rNew) && !rNew.lastCheckedAt) inspectCurrentTargetOnce(rNew);
        if (allKeywordsMatched()) break;
    }
    // 2) 若还没找齐（比如用户手动进在中间），回顶向上再扫
    if (!allKeywordsMatched() && order.length > 0 && isRunning && !isLiveList()) {
        if (travelToTarget(order[0])) {
            let upRef = order[0];
            for (let u = 0; u < 8 && !allKeywordsMatched() && isRunning; u++) {
                swipePct(-1, swipePctCfg());
                pauseSleep(1150);
                if (isEndedPageFast() || isLiveList() || feedUiHit()) break;
                let nmU = readTitle();
                if (!nmU || sameShop(nmU, upRef)) {
                    pauseSleep(450); dropFrame(); nmU = readTitle();
                }
                if (!nmU || sameShop(nmU, upRef)) break;
                syncOrder(nmU, -1);
                lastArriveAt = Date.now();
                let rUp = getOrCreateRoom(nmU, curPos);
                if (isActiveTarget(rUp) && !rUp.lastCheckedAt) inspectCurrentTargetOnce(rUp);
                upRef = nmU;
            }
        }
    }
    // 3) 若仍有未读过的目标房，按由近到远逐一补读一次（已在里面则跳过不再来回折返）
    let tgts = activeTargets(), todo = [];
    for (let i = 0; i < tgts.length; i++) {
        if (!tgts[i].lastCheckedAt && tgts[i].bagState === "UNKNOWN") todo.push(tgts[i]);
    }
    todo.sort(function (a, b) {
        let da = Math.abs(indexInOrder(a.name) - curPos), db = Math.abs(indexInOrder(b.name) - curPos);
        return da - db;
    });
    for (let i = 0; i < todo.length && isRunning; i++) {
        let r = todo[i];
        if (!travelToTarget(r.name)) continue;
        inspectCurrentTargetOnce(r);
    }
    let sum = [], nowS = Date.now(), allT = activeTargets();
    for (let i = 0; i < allT.length; i++) {
        let rr = allT[i];
        sum.push(shortName(rr.name) + "=" + (rr.endAt > nowS ? fmtSec((rr.endAt - nowS) / 1000) : rr.bagState));
    }
    if (sum.length) log("=== 开局巡查完成：" + sum.join(" | ") + " ===");
}

function handleManualIfAny(curRoom) {
    if (!manualReq) return false;
    let cmd = manualReq; manualReq = "";
    if (cmd === "prev" || cmd === "next") {
        swipePct(cmd === "next" ? 1 : -1, swipePctCfg());
        pauseSleep(950);
        let nm = readTitle();
        if (nm) { syncOrder(nm, cmd === "next" ? 1 : -1); getOrCreateRoom(nm, curPos); }
        manualHoldUntil = Date.now() + 25000;
        return true;
    }
    if (cmd === "select") { doManualSelect(); singleEmptySince = 0; return true; }
    if (cmd === "verify") { doManualVerify(curRoom); return true; }
    if (cmd === "auto") {
        let best = earliestOtherActiveTarget(null);
        if (best) travelToTarget(best.name);
        else toast("暂无已知开奖时间");
        manualHoldUntil = Date.now() + 20000;
        return true;
    }
    if (cmd === "resync") { rooms = []; order = []; curPos = -1; curName = ""; singleEmptySince = 0; patrolTailAt = 0; discoverTargets(); return true; }
    return false;
}

function mainLoop() {
    let idleMs = cfgNum("maxIdleMin", 40, 5, 180) * 60000;
    lastFoundBagAt = Date.now();
    discoverTargets();

    while (isRunning && !stopReason) {
        waitIfPaused();
        if (!isDouyinForeground()) { pauseSleep(800); continue; }
        if (Date.now() - lastFoundBagAt > idleMs) {
            log("连续超过设定分钟无目标福袋，结束运行");
            if (storage.get("autoHome", false)) pendingHome = true;
            break;
        }
        let here = readTitle();
        if (!here) {
            if (isEndedPageFast()) {
                let cr = curName ? findRoomByName(curName) : null;
                if (cr) markRoomClosed(cr);
                let nx = activeTargets()[0];
                if (nx) enterFromListByName(nx.name); else enterFirstLiveCard();
                pauseSleep(1000); continue;
            }
            if (isLiveList() || feedUiHit()) {
                let nx = activeTargets()[0];
                if (nx) enterFromListByName(nx.name); else enterFirstLiveCard();
                pauseSleep(1000); continue;
            }
            pauseSleep(800); continue;
        }
        if (indexInOrder(here) === -1) syncOrder(here, 1); else curName = here;
        let room = getOrCreateRoom(here, curPos);
        if (handleManualIfAny(room)) continue;
        if (room.closed) { pauseSleep(400); continue; }

        if (!isTargetSlot(room)) {
            singleEmptySince = 0;
            if (Date.now() < manualHoldUntil) { act("路过 " + here.slice(0, 5), 0); pauseSleepManual(700); continue; }
            let dSk = chooseNext(room);
            if (dSk.action === "GO" && dSk.room) travelToTarget(dSk.room.name);
            else if (activeTargets()[0]) travelToTarget(activeTargets()[0].name);
            else pauseSleepManual(900);
            continue;
        }

        let rr = handleResult(room, false);
        if (rr !== "NONE") {
            resetRoomBag(room); room.refreshCnt = 0; singleEmptySince = 0;
            postDrawRefresh(room);
            continue;
        }

        let remSelf = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : -1;
        let freshStay = (lastNavAt > 0 && (room.lastCheckedAt || 0) < lastNavAt) || !(room.lastCheckedAt > 0);
        let needFullWait = !room.isJoined && freshStay;
        let bagWait = needFullWait ? (remSelf > 5 && remSelf <= 18 ? Math.max(1500, Math.floor((remSelf - 3) * 1000)) : 0) : 1500;
        let bag = waitBagInRoom(room, bagWait);
        if (bag) {
            singleEmptySince = 0; lastFoundBagAt = Date.now();
            let nowB = Date.now();
            let rejectedActive = (room.prizeOK === false && room.endAt > nowB - 8000);
            let needInspect = !rejectedActive && (room.prizeOK === null || room.endAt <= nowB - 4000 || room.endAtSrc !== "popup");
            if (needInspect && nowB >= (room.timeBugUntil || 0) && nowB >= (room.nextJoinTryAt || 0)) {
                openAndInspectRoom(room, bag, true);
                if (room.isJoined) { lockUntilDraw(room); continue; }
            }
            remSelf = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : -1;
            if (!room.isJoined && room.prizeOK !== false && remSelf > 0 && remSelf <= (room.joinTargetSec || cfgNum("joinMaxSec", 50, 12, 120)) + 3 &&
                Date.now() >= (room.nextJoinTryAt || 0) && Date.now() >= (room.timeBugUntil || 0)) {
                if (clickAndConfirmJoin(room, null)) { lockUntilDraw(room); continue; }
            }
            if (room.isJoined) { lockUntilDraw(room); continue; }
        } else {
            room.lastCheckedAt = Date.now();
            if (room.endAt <= Date.now() && !room.isJoined) {
                if (room.bagState !== "REVISIT") { room.bagState = "NONE"; room.noneUntil = Date.now() + 60000; }
            }
        }

        if (room.visitPurpose === "timegap" && !(room.endAt > Date.now() + 8000)) {
            let tgWaited = Date.now() - (room.timeGapTriedAt || 0);
            if (tgWaited >= cfgNum("enterWaitSec", 16, 12, 30) * 1000) {
                if (bag && Date.now() >= (room.timeBugUntil || 0) && openAndInspectRoom(room, bag, true) && room.endAt > Date.now() + 8000) {
                    if (room.isJoined) { lockUntilDraw(room); continue; }
                } else {
                    room.visitPurpose = "";
                    room.timeGapFailAt = Date.now();
                    room.timeGapFailCnt = (room.timeGapFailCnt || 0) + 1;
                    log("[" + room.name + "] 登记时间超时未读出 → 冷却后再来");
                }
            }
        }

        let dec = chooseNext(room);
        if (dec.action === "GO" && dec.room) {
            singleEmptySince = 0;
            let selfSt = room.endAt > Date.now() ? fmtSec((room.endAt - Date.now()) / 1000) : (room.prizeOK === false ? "非目标" : room.bagState);
            if (dec.why === "登记时间") { dec.room.visitPurpose = "timegap"; dec.room.timeGapTriedAt = Date.now(); }
            log("[" + dec.why + "] " + shortName(room.name) + "(" + selfSt + ") → " + shortName(dec.room.name) + (dec.rem > 0 ? " (剩" + fmtSec(dec.rem) + ")" : ""));
            if (travelToTarget(dec.room.name)) {
                if (dec.why === "登记时间") dec.room.timeGapTriedAt = Date.now();
            } else {
                dec.room.navFailUntil = Date.now() + 30000;
                if (dec.why === "登记时间") {
                    dec.room.visitPurpose = "";
                    dec.room.timeGapFailAt = Date.now();
                    dec.room.timeGapFailCnt = (dec.room.timeGapFailCnt || 0) + 1;
                }
            }
            continue;
        }
        if (dec.action === "STAY") {
            act("等窗口 " + shortName(room.name) + (dec.rem > 0 ? " " + fmtSec(dec.rem) : ""), 0);
            humanLike(room);
            pauseSleepManual(1200);
            continue;
        }

        // 单房定时强刷兜底（防不弹新袋图标 bug）
        if (activeTargetCount() <= 1 && isActiveTarget(room) && !(room.endAt > Date.now())) {
            if (!singleEmptySince) singleEmptySince = Date.now();
            let sr = cfgNum("singleIdleRefreshSec", 90, 0, 300);
            if (sr > 0 && (Date.now() - singleEmptySince) >= Math.max(45, sr) * 1000) {
                log("🔄 单房连续 " + Math.round((Date.now() - singleEmptySince) / 1000) + " 秒未见袋 → 主动强刷");
                singleEmptySince = Date.now();
                slideAwayAndBack(room);
                continue;
            }
        } else {
            singleEmptySince = 0;
        }
        act("等待新袋", 0);
        humanLike(room);
        pauseSleepManual(1500);
    }
    log("=== 脚本结束" + (stopReason ? "：" + stopReason : "") + " ===");
    if (pendingHome) { pauseSleep(600); try { home(); } catch (e) { } }
}
function shortName(n) { let c = cleanName(n); return c.length > 5 ? c.slice(0, 5) : c; }

// ==================== 11. 启动 / 停止与 UI 绑定 ====================

function saveUIConfigs() {
    storage.put("patrolMaxN", Math.max(1, Math.min(TARGET_MAX_LIMIT, parseInt(ui.patrolMaxN.text(), 10) || 2)));
    storage.put("targetRoomsText", String(ui.targetRoomsText.text() || "").trim());
    storage.put("enterWaitSec", Math.max(12, Math.min(30, parseInt(ui.enterWaitSec.text(), 10) || 16)));
    storage.put("newBagWaitSec", Math.max(5, Math.min(60, parseInt(ui.newBagWaitSec.text(), 10) || 16)));
    let sr = parseInt(ui.singleIdleRefreshSec.text(), 10); if (isNaN(sr)) sr = 90;
    storage.put("singleIdleRefreshSec", sr <= 0 ? 0 : Math.max(45, Math.min(300, sr)));
    storage.put("maxIdleMin", Math.max(5, Math.min(180, parseInt(ui.maxIdleMin.text(), 10) || 40)));
    storage.put("rescanUnknown", ui.rescanToggle.isChecked());

    let a = parseInt(ui.joinMinSec.text(), 10) || 25, b = parseInt(ui.joinMaxSec.text(), 10) || 50;
    if (a > b) { let t = a; a = b; b = t; }
    storage.put("joinMinSec", Math.max(10, Math.min(120, a)));
    storage.put("joinMaxSec", Math.max(12, Math.min(120, b)));
    storage.put("rushDrawSec", Math.max(20, Math.min(120, parseInt(ui.rushDrawSec.text(), 10) || 75)));
    storage.put("joinConfirmMs", Math.max(180, Math.min(1200, parseInt(ui.joinConfirmMs.text(), 10) || 400)));

    storage.put("onlyTargetPrize", ui.onlyTargetToggle.isChecked());
    storage.put("prizeWhiteWords", ui.prizeWhiteWords.text().trim());
    storage.put("prizeBlackWords", ui.prizeBlackWords.text().trim());
    storage.put("unknownAsTarget", ui.unknownAsTargetToggle.isChecked());
    storage.put("weakRodAsTarget", ui.weakRodToggle.isChecked());
    storage.put("fanClubMode", ui.fcAuto.isChecked() ? "auto" : "off");
    storage.put("randomLike", ui.randomLikeToggle.isChecked());
    storage.put("swipePct", Math.max(8, Math.min(SWIPE_PCT_MAX, parseInt(ui.swipePct.text(), 10) || 18)));
    storage.put("swipeMs", Math.max(60, Math.min(900, parseInt(ui.swipeMs.text(), 10) || 150)));
    storage.put("edgeSwipePct", Math.max(20, Math.min(45, parseInt(ui.edgeSwipePct.text(), 10) || 30)));
    storage.put("autoHome", ui.autoHomeToggle.isChecked());
    storage.put("noRoomHome", ui.noRoomHomeToggle.isChecked());
}

function stopAll() {
    isRunning = false; isPaused = false; tickerOn = false;
    try { if (workThread && workThread.isAlive()) workThread.interrupt(); } catch (e) { }
    try { if (floatWindow) floatWindow.close(); } catch (e) { }
    floatWindow = null; dropFrame();
    try { device.cancelKeepingAwake(); } catch (e) { }
    log("脚本已停止");
}

ui.resetStatBtn.on("click", function () { storage.put("joinCount", 0); storage.put("winCount", 0); refreshStatUI(); toast("已清零"); });
ui.openLogBtn.on("click", function () { if (logPath) { try { app.viewFile(logPath); } catch (e) { toast(logPath); } } else toast("尚无日志"); });
ui.stopBtn.on("click", function () { stopAll(); toast("已停止"); });

ui.startBtn.on("click", function () {
    saveUIConfigs();
    if (isRunning) { toast("正在运行中"); return; }
    W = device.width; H = device.height;
    if (!W || !H) { toast("获取屏幕尺寸失败"); return; }
    initLogFile();
    isPaused = false; isRunning = true;
    rooms = []; order = []; curPos = -1; curName = ""; stopReason = ""; pendingHome = false;
    lastNavAt = 0; lastArriveAt = 0; lastBackAt = 0; lastLikeAt = 0; patrolTailAt = 0; manualHoldUntil = 0; singleEmptySince = 0;
    manualReq = ""; manualBusy = false;

    initFloaty();
    refreshStatUI();
    toast("已启动，请切到抖音直播间");

    workThread = threads.start(function () {
        try {
            try { auto.waitFor(); } catch (e) { }
            if (!requestScreenCapture()) { toast("截屏权限被拒绝"); return; }
            device.keepScreenDim();
            if (!initOcr()) { toast("OCR 不可用"); return; }
            let tW = 0;
            while (!isDouyinForeground() && tW < 60000) { sleep(500); tW += 500; }
            mainLoop();
        } catch (err) {
            log("运行异常: " + err);
        } finally {
            stopAll();
        }
    });
});

events.on("exit", stopAll);
refreshStatUI();
