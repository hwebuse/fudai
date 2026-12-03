"ui";

/**
 * ============================================================================
 * WorkBuddy 抖音福袋助手 v1  ·  仅模式 C（固定前 N 间 / 上下滑巡查）
 * ============================================================================
 *
 * 适用：你已经把想抽的 3 个直播间排到关注流前三位，只认「鱼竿」类奖品。
 *
 * 玩法（按你的思路实现）：
 *   1. 开局锚定到 1 号房，顺序下滑把 N 间房各看一遍：记开奖时间、验奖品；
 *   2. 调度器每轮按「绝对开奖时间 - 切房耗时」全局排序，永远去最近开奖的那间；
 *   3. 进入报名窗口（默认 70~80s）→ 点开福袋 → 一键发表评论 → 回读校验；
 *   4. 报名成功锁房等开奖；开奖结果窗关掉后【立刻走】，绝不等新福袋
 *      （你说的新袋最少 5 分钟才发，原地等 15 秒是纯浪费，还会错过别的房）；
 *   5. 刚开过奖的房挂「待回访」，只在空档期回去，且回来先上下滑强刷一次
 *      （解决「新福袋不显示，必须重进/滑一下才出来」的 bug）；
 *   6. 新进房等 12 秒才显示福袋，时间不够就不去，保证能赶回最近开奖房。
 *
 * 相对 v17 / deepseek v1-C 修掉的坑：
 *   [P0] 时间基准单调锁：倒计时期间拒绝任何向上跳变，OCR 读到别的 MM:SS
 *        （券图标、活动倒计时、"福"字粘连读成 08:59）绝不覆盖 endAt。
 *        v17 的 syncRoomFromTopLeftTag 正是被这个锁死在 60 秒，永不报名。
 *   [P0] 报名触发多源 + 死线：endAt 基准 / 胶囊直读 / 剩 15 秒强制兜底，
 *        三条任一命中就报，且最多 3 次，绝不再出现「点不开也不动」。
 *   [P0] 开窗与报名解耦：店名绑定免验后依然有死线兜底，不会出现
 *        「已绑定 → 永远不点开福袋」。
 *   [P1] 「已参与」判定排除「358人已参与」这类统计文案。
 *   [P1] 一帧没读到福袋不清状态，连续确认才判无袋（v17 一帧就 reset）。
 *   [P1] 报名必须回读校验才计数（v17 点完就 +1，会虚报）。
 *   [P1] 结果弹窗检测窗口放宽到开奖前 20s ~ 开奖后 45s。
 *   [P2] 只认带福袋特征的倒计时，券/红包/权益图标一律跳过并记住坐标。
 *   [P2] 帧复用 + recycle，长时间跑不涨内存。
 *
 * 使用：手动打开抖音，停在关注流里任意直播间 → 点「保存并启动」。
 *
 * ---- GLM 修订（基于 v1 逐行复审）----
 *   [G1] 锁房紧急逃生改为「本房已开奖才弃结果窗」：原先别房 22 秒内开奖就弃单，
 *        会把【已报名、还有 30 秒才开奖】的袋直接作废——两房开奖相近时必丢奖。
 *   [G2] 滑动到达的房间按「新进房 12 秒」探测（arrivedAt 机制）：原先 SEEN 房
 *        只探 2.6 秒，而切房后胶囊最短 12 秒才显示，GO 过去后会空转干等。
 *   [G3] 待回访房间指数退避（40→80→160→320s，上限 400s）：新袋至少 5 分钟，
 *        原先 40 秒一回访，空档期全耗在来回横跳上。
 *   [G4] 锁房 hardStop 12 → 22 分钟：覆盖 20 分钟倒计时上限，防误杀慢袋，
 *        超时时若倒计时未尽会打警告日志再放弃。
 *   [G5] 主循环回填占位店名：巡查时没认出的房间，后续认出即回填真名，
 *        保证店名纠正槽位的机制始终可用。
 *   [G6] 补时间机制（对齐 v1-c 的 judgeRoomPrize）：奖品已确认但没时间基准时，
 *        每 20 秒开一次弹窗读「后开奖」补时间，避免 prizeOK=true + endAt=0 的状态锁死。
 * ============================================================================
 */

// ==================== 0. 存储与几何常量 ====================

let ST = storages.create("wbfudai_v1");

// 屏幕比例常量：换机只改这里
const C = {
    iconY1: 0.100, iconY2: 0.198,
    pillY: 0.138, pillH: 0.044,
    scanXMax: 0.740,
    slotA_L: 0.010, slotA_W: 0.270,
    slotB_L: 0.240, slotB_W: 0.260,
    slotC_L: 0.460, slotC_W: 0.280,
    iconOffsetY: 0.012,

    titleL: 0.130, titleT: 0.036, titleW: 0.340, titleH: 0.036,
    popupTop: 0.440, popupH: 0.540,
    joinBtnY: 0.905,
    resultTop: 0.180, resultH: 0.640,

    listTop: 0.110, listH: 0.865,
    closeBtnX: 0.943, closeBtnY: 0.067,
    swipeTop: 0.780, swipeBottom: 0.215,
    swipeMidX: 0.500, swipeJitterX: 0.030
};

const DEF_WHITE = "钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿,海竿,矶竿,筏竿,溪流竿";
const DEF_BLACK = "竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩,竿稍,竿梢,钓箱,抄网";

// ==================== 1. UI ====================

ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="WorkBuddy 福袋助手 v1-Deep · 仅模式C" textSize="19sp" textColor="#1A1A1A" textStyle="bold" marginBottom="2"/>
            <text text="固定前 3 间上下滑巡查 → 只认鱼竿 → 谁先开奖去谁 → 开奖即走、空档重扫" textSize="10.5sp" textColor="#666666" marginBottom="8"/>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、巡查与调度" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal gravity="center_vertical">
                        <text text="巡查房间数" textSize="12sp" w="95dp"/>
                        <input id="patrolMaxN" inputType="number" text="{{ST.get('patrolMaxN','3')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="个 (1~6，已排前三位就填 3)" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="报名窗口" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{ST.get('joinMinSec','70')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="~" textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{ST.get('joinMaxSec','80')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (比 59 提前，给切房留缓冲)" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{ST.get('enterWaitSec','12')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (新进房 12s 才显示)" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="开奖冲突阈值" textSize="12sp" w="95dp"/>
                        <input id="conflictGapSec" inputType="number" text="{{ST.get('conflictGapSec','90')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (两房间隔小于此值会告警)" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <Switch id="anchorToggle" text="启动时自动上滑锚定到 1 号房" checked="{{ST.get('anchorOnStart', true)}}" textSize="12sp"/>
                    <Switch id="rescanToggle" text="空档期回去重扫「待回访/未知」房间" checked="{{ST.get('rescanUnknown', true)}}" textSize="12sp"/>
                    <Switch id="hardRefreshToggle" text="重扫时先上下滑一次强刷（治福袋不显示）" checked="{{ST.get('hardRefresh', true)}}" textSize="12sp"/>
                    <Switch id="postDrawWaitToggle" text="开奖后原地等新福袋（不建议开，新袋要 5 分钟）" checked="{{ST.get('postDrawWait', false)}}" textSize="12sp"/>
                    <Switch id="lockAfterJoinToggle" text="报名后留在房间等开奖" checked="{{ST.get('lockAfterJoin', true)}}" textSize="12sp"/>
                    <horizontal gravity="center_vertical" marginTop="2">
                        <text text="无福袋超时" textSize="12sp" w="95dp"/>
                        <input id="maxIdleMin" inputType="number" text="{{ST.get('maxIdleMin','30')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="分钟自动停止" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、奖品过滤（只认鱼竿）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="onlyTargetToggle" text="开启奖品过滤（非鱼竿不报名）" checked="{{ST.get('onlyTargetPrize', true)}}" textSize="12sp" marginBottom="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="必含词" textSize="12sp" w="62dp"/>
                        <input id="prizeWhiteWords" text="{{ST.get('prizeWhiteWords','钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿,海竿,矶竿,筏竿,溪流竿')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除词" textSize="12sp" w="62dp"/>
                        <input id="prizeBlackWords" text="{{ST.get('prizeBlackWords','竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩,竿稍,竿梢,钓箱,抄网')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <Switch id="unknownAsTargetToggle" text="读不出奖品（纯图片/识别空）时按「目标」处理" checked="{{ST.get('unknownAsTarget', true)}}" textSize="12sp"/>
                    <Switch id="weakRodToggle" text="剔除排除词后只出现单个「竿」字也算目标" checked="{{ST.get('weakRodAsTarget', true)}}" textSize="12sp"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、其它" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="fanClubGroup" orientation="vertical">
                        <radio id="fcOff" text="需要粉丝团的福袋：跳过（不花钱）" checked="{{ST.get('fanClubMode','off') === 'off'}}" textSize="12sp"/>
                        <radio id="fcAuto" text="需要粉丝团的福袋：自动加入（消耗 1 抖币）" checked="{{ST.get('fanClubMode','off') === 'auto'}}" textSize="12sp"/>
                    </radiogroup>
                    <Switch id="randomLikeToggle" text="等待时偶尔拟人点赞（默认关，避免干扰）" checked="{{ST.get('randomLike', false)}}" textSize="12sp"/>
                    <Switch id="debugToggle" text="输出调度决策日志（排查用）" checked="{{ST.get('debugLog', true)}}" textSize="12sp"/>
                    <text text="四、看板" textStyle="bold" textColor="#333333" textSize="13sp" marginTop="6" marginBottom="2"/>
                    <text id="statText" text="累计参与：0 次 | 累计中奖：0 次" textSize="13sp" textColor="#0066CC"/>
                    <text id="logText" text="最近：等待启动..." textSize="10.5sp" textColor="#555555" marginTop="3"/>
                    <horizontal>
                        <button id="resetStatBtn" text="清零统计" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                        <button id="openLogBtn" text="查看日志" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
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
let tickerOn = false;
let isPaused = false;
let isRunning = false;

let W = 0, H = 0;

let slots = [];        // 固定槽位：slots[i] = 房间对象
let slotCount = 3;
let curSlot = 0;       // 当前物理槽位
let dir = 1;

let lastFoundBagAt = 0;
let lastLikeAt = 0;
let logPath = "";
let lastFloatyStatus = "待机";

// ==================== 3. 日志 / 统计 ====================

function pad2(n) { return (n < 10 ? "0" : "") + n; }

function todayStr() {
    let d = new Date();
    return "" + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
}

function initLogFile() {
    try {
        files.ensureDir("/sdcard/WorkBuddyFudai/");
        logPath = "/sdcard/WorkBuddyFudai/log_" + todayStr() + ".log";
        files.append(logPath, "\n===== " + new Date().toTimeString().slice(0, 8) + " 启动 WorkBuddy v1-Deep =====\n");
    } catch (e) { logPath = ""; }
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

function dbg(msg) { if (ST.get("debugLog", true)) log(msg); }

function fmtSec(s) {
    let v = Math.max(0, Math.round(s));
    return pad2(Math.floor(v / 60)) + ":" + pad2(v % 60);
}

function refreshStatUI() {
    let j = parseInt(ST.get("joinCount", 0), 10) || 0;
    let w = parseInt(ST.get("winCount", 0), 10) || 0;
    try {
        ui.run(function () {
            try { if (ui.statText) ui.statText.setText("累计参与：" + j + " 次 | 累计中奖：" + w + " 次"); } catch (e) { }
        });
    } catch (e) { }
}

function countJoinOnce(room, why) {
    if (!room.bagKey) room.bagKey = room.key + "#" + Math.round((room.endAt || Date.now()) / 1000);
    if (room.countedBagKey === room.bagKey) return;
    room.countedBagKey = room.bagKey;
    let n = (parseInt(ST.get("joinCount", 0), 10) || 0) + 1;
    ST.put("joinCount", n);
    refreshStatUI();
    log("✅ 记一次参与 [" + room.name + "] " + why + "（累计 " + n + "）");
}

// ==================== 4. 暂停 / 点击 / 滑动 ====================

function waitIfPaused() { while (isPaused) sleep(250); }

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
    pauseSleep(fast ? random(420, 700) : random(850, 1300));
}

function swipeOne(dirn) {
    let j = Math.floor(W * C.swipeJitterX);
    let sx = Math.floor(W * C.swipeMidX) + random(-j, j);
    let ex = sx + random(-18, 18);
    let y1, y2;
    if (dirn > 0) { y1 = Math.floor(H * C.swipeTop); y2 = Math.floor(H * C.swipeBottom); }
    else { y1 = Math.floor(H * C.swipeBottom); y2 = Math.floor(H * C.swipeTop); }
    try { swipe(sx, y1, ex, y2, random(320, 430)); } catch (e) { }
    dropFrame();
}

// ==================== 5. 取帧 / OCR ====================

let _frame = null;
let _frameAt = 0;

function getFrame(maxAge) {
    let age = maxAge || 800;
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

let ocrEngine = null;

function initOcr() {
    try {
        if (typeof $ocr !== "undefined" && typeof $ocr.create === "function") {
            try { ocrEngine = $ocr.create({ models: "default" }); log("OCR: $ocr.create"); return true; } catch (e) { }
        }
        if (typeof ocr !== "undefined") {
            if (ocr.mlkit && typeof ocr.mlkit.detect === "function") { ocrEngine = ocr.mlkit; log("OCR: ML Kit"); return true; }
            if (typeof ocr.detect === "function") { ocrEngine = ocr; log("OCR: 全局 ocr"); return true; }
        }
    } catch (e) { log("OCR 初始化异常: " + e); }
    log("⚠ 未找到可用 OCR 引擎");
    return false;
}

function detectRaw(img) {
    try {
        if (ocrEngine && typeof ocrEngine.detect === "function") return ocrEngine.detect(img);
        if (typeof ocr !== "undefined" && typeof ocr.detect === "function") return ocr.detect(img);
    } catch (e) { }
    return null;
}

// 返回 [{raw, text, x, y}]，坐标是屏幕绝对坐标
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
        let img = clip, sc = 1.0;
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
            out.push({ raw: String(txt), text: String(txt).replace(/\s+/g, ""), x: L + cx, y: T + cy });
        }
    } catch (e) { } finally {
        if (scaled) { try { scaled.recycle(); } catch (e) { } }
        if (clip) { try { clip.recycle(); } catch (e) { } }
    }
    return out;
}

// ==================== 6. 文本工具 ====================

// 只认冒号分隔的 MM:SS，绝不把「299.00 / 11.11 / 5/8」当倒计时
function parseSec(txt) {
    if (!txt) return 0;
    let s = String(txt).replace(/[Oo〇○]/g, "0").replace(/[lI|!]/g, "1")
        .replace(/：/g, ":").replace(/\s+/g, "");
    let m = s.match(/(\d{1,2}):(\d{2})/);
    if (m) {
        let mm = parseInt(m[1], 10), ss = parseInt(m[2], 10);
        if (mm <= 20 && ss < 60 && (mm * 60 + ss) >= 2) return mm * 60 + ss;
    }
    let m2 = s.match(/(\d{1,2})分(?:(\d{1,2})秒?)?/);
    if (m2) {
        let mm = parseInt(m2[1], 10), ss = m2[2] ? parseInt(m2[2], 10) : 0;
        if (mm <= 20 && ss < 60 && (mm * 60 + ss) >= 2) return mm * 60 + ss;
    }
    return 0;
}

function isCouponTag(t) {
    let s = String(t || "");
    if (s.indexOf("福袋") !== -1 || s.indexOf("后开奖") !== -1) return false;
    return s.indexOf("券") !== -1 || s.indexOf("红包") !== -1 || s.indexOf("优惠") !== -1 ||
        s.indexOf("满减") !== -1 || s.indexOf("折扣") !== -1 || s.indexOf("补贴") !== -1 ||
        s.indexOf("购物金") !== -1 || s.indexOf("权益") !== -1 || s.indexOf("领") !== -1;
}

function tagStateOf(t) {
    let s = String(t || "");
    if (s.indexOf("已参") !== -1 || s.indexOf("已领") !== -1 || s.indexOf("参与成功") !== -1) return "joined";
    if (s.indexOf("待参") !== -1 || s.indexOf("去参与") !== -1 || s.indexOf("立即参与") !== -1) return "pending";
    return "";
}

// 「358人已参与」「已参与人数」不是本人已报名
function isRealJoinedTag(t) {
    let s = String(t || "").replace(/\s+/g, "");
    if (s.indexOf("任务已完成") !== -1 || s.indexOf("请勿离开直播间") !== -1 ||
        s.indexOf("参与成功") !== -1 || s.indexOf("已参与抽奖") !== -1) return true;
    if (s.indexOf("已参") === -1) return false;
    let s2 = s.split("人已参与").join("").split("已参与人数").join("");
    s2 = s2.replace(/已参与\d+/g, "").replace(/\d+人已参与/g, "");
    return s2.indexOf("已参") !== -1;
}

const UI_NOISE = ["巡查", "参数", "模式", "指定", "名单", "奖品", "过滤", "粉丝团", "看板",
    "设置", "启动", "停止", "保存", "统计", "清零", "窗口", "悬浮", "标签", "按钮", "输入", "日志",
    "直播", "商品", "信息", "评论", "礼物", "点赞", "分享", "关注", "好评", "销量", "口碑",
    "人气", "保障", "退货", "物流", "评分", "榜单", "底价", "补贴", "领取", "优惠", "包邮"];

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
    return t.replace(/\s+/g, "").slice(0, 4);
}

function roomKey(n) { return coreKey(cleanName(n)) + (cleanName(n).indexOf("户外") !== -1 ? "@out" : ""); }

function isPlausibleTitle(nm) {
    if (!nm || nm.length < 2 || nm.length > 14) return false;
    for (let i = 0; i < UI_NOISE.length; i++) if (nm.indexOf(UI_NOISE[i]) !== -1) return false;
    let kws = ["店", "旗舰", "官方", "户外", "专卖", "专营", "渔具", "钓具", "品牌", "专柜", "商城"];
    for (let i = 0; i < kws.length; i++) if (nm.indexOf(kws[i]) !== -1) return true;
    return /^[\u4e00-\u9fa5]{2,4}$/.test(nm);
}

function sameShop(a, b) {
    let ca = cleanName(a), cb = cleanName(b);
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    if ((ca.indexOf("户外") !== -1) !== (cb.indexOf("户外") !== -1)) return false;
    let ka = coreKey(ca), kb = coreKey(cb);
    if (ka.length >= 2 && kb.length >= 2) {
        if (ka === kb) return true;
        if (ca.indexOf(kb) !== -1 || cb.indexOf(ka) !== -1) return true;
    }
    return false;
}

function shortName(n) { let c = cleanName(n); return c.length > 5 ? c.slice(0, 5) : c; }
function dispName(n) { let c = cleanName(n); return c.length > 9 ? c.slice(0, 9) : c; }

function isDouyinForeground() {
    let p = "";
    try { p = currentPackage(); } catch (e) { return true; }
    if (!p) return true;
    return p.indexOf("aweme") !== -1 || p.indexOf("douyin") !== -1;
}

// ==================== 7. 左上角福袋识别（券图标排除） ====================

function iconY(textY) {
    let y = Math.floor(textY - H * C.iconOffsetY);
    return Math.max(Math.floor(H * 0.100), Math.min(Math.floor(H * 0.170), y));
}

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
            { first: "#F788D8", offsets: [[5, 4, "#EE6AC8"], [-4, 5, "#FCA2E4"], [0, -5, "#FFB8EC"]], th: 40 },
            { first: "#EE60C2", offsets: [[6, 3, "#F664BC"], [-4, -8, "#B49CF8"], [2, -3, "#FFEFF8"]], th: 40 }
        ];
        for (let i = 0; i < tpls.length; i++) {
            if (images.findMultiColors(f, tpls[i].first, tpls[i].offsets,
                { region: [rx, ry, rw, rh], threshold: tpls[i].th })) return true;
        }
    } catch (e) { }
    return false;
}

function findByColor(minX) {
    try {
        let f = getFrame();
        if (!f) return null;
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
            let pt = images.findMultiColors(f, tpls[i].first, tpls[i].offsets,
                { region: [startX, regY, regW, regH], threshold: tpls[i].th });
            if (pt) return { x: pt.x, y: pt.y + 6, remainSec: 0, tag: "粉紫图标", state: "", src: "color" };
        }
    } catch (e) { }
    return null;
}

/**
 * 找福袋。核心修复：一个 MM:SS 只有在「文字带福袋特征」或「附近有粉紫图标」
 * 或「x 落在已学会的福袋区间」时才被采纳。v17 把任意 MM:SS 都当福袋，
 * 于是券图标/活动倒计时会把开奖时间反复推后，卡死在 60 秒。
 */
function findFudai(light, minX, room) {
    let lo = minX || 0;
    let y1 = Math.floor(H * C.iconY1), y2 = Math.floor(H * C.iconY2);
    let xMax = Math.floor(W * C.scanXMax);

    function trusted(it, sec) {
        if (it.x < lo) return false;
        if (isCouponTag(it.text)) return false;
        let hasWord = (it.text.indexOf("福袋") !== -1 || it.text.indexOf("后开奖") !== -1 ||
            it.text.indexOf("待参") !== -1 || it.text.indexOf("已参") !== -1);
        if (hasWord) return true;
        if (hasPinkIcon(it.x)) return true;
        if (room && room.bagX > 0 && Math.abs(it.x - room.bagX) < W * 0.055) return true;
        return false;
    }

    // 1) 无障碍节点（最快、最准）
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
                let fake = { x: b.centerX(), y: b.centerY(), text: txt };
                if (trusted(fake, sec)) {
                    return { x: b.centerX(), y: iconY(b.centerY()), remainSec: sec,
                        tag: txt, state: tagStateOf(txt), src: "node" };
                }
            }
        }
    }

    // 2) 胶囊窄带 2.4 倍微距 OCR
    let bandT = Math.floor(H * C.pillY), bandH = Math.floor(H * C.pillH);
    let slotsX = [
        [Math.max(lo, Math.floor(W * C.slotA_L)), Math.floor(W * C.slotA_W)],
        [Math.max(lo, Math.floor(W * C.slotB_L)), Math.floor(W * C.slotB_W)],
        [Math.max(lo, Math.floor(W * C.slotC_L)), Math.floor(W * C.slotC_W)]
    ];
    let pink = [], word = [], other = [], tagCand = [];
    for (let si = 0; si < slotsX.length; si++) {
        let L0 = slotsX[si][0];
        let W0 = Math.min(slotsX[si][1], xMax - L0);
        if (W0 < 24) continue;
        let items = ocrRegion(L0, bandT, W0, bandH, 2.4);
        for (let i = 0; i < items.length; i++) {
            let it = items[i];
            if (it.x < lo || isCouponTag(it.text)) continue;
            let sec = parseSec(it.raw || it.text);
            if (sec >= 2 && sec <= 1800 && trusted(it, sec)) {
                let c = { x: it.x, y: iconY(it.y), remainSec: sec, tag: it.text,
                    state: tagStateOf(it.text), src: "pill" };
                if (hasPinkIcon(it.x)) pink.push(c);
                else if (it.text.indexOf("福袋") !== -1 || it.text.indexOf("后开奖") !== -1) word.push(c);
                else other.push(c);
                continue;
            }
            let st = tagStateOf(it.text);
            if (st && trusted(it, 0)) tagCand.push({ x: it.x, y: iconY(it.y), remainSec: 0,
                tag: it.text, state: st, src: "pillTag" });
        }
    }
    if (pink.length) return pink[0];
    if (word.length) return word[0];
    if (other.length) return other[0];
    if (tagCand.length) return tagCand[0];
    if (light) return null;

    // 3) 常规高度带兜底
    let items3 = ocrRegion(Math.max(0, lo), y1, Math.min(W, xMax - lo), y2 - y1, 1.0);
    for (let i = 0; i < items3.length; i++) {
        let it = items3[i];
        if (it.x < lo || isCouponTag(it.text) || !trusted(it, 0)) continue;
        let sec = parseSec(it.raw || it.text);
        if (sec >= 2 && sec <= 1800) {
            return { x: it.x, y: iconY(it.y), remainSec: sec, tag: it.text,
                state: tagStateOf(it.text), src: "band" };
        }
        let st = tagStateOf(it.text);
        if (st) return { x: it.x, y: iconY(it.y), remainSec: 0, tag: it.text, state: st, src: "bandTag" };
    }
    // 4) 粉紫图标找色
    return findByColor(lo);
}

function isLoadingScreen() {
    let f = getFrame(400);
    if (!f) return true;
    let pts = [[0.2, 0.2], [0.5, 0.2], [0.8, 0.2], [0.2, 0.5], [0.5, 0.5],
        [0.8, 0.5], [0.2, 0.8], [0.5, 0.8], [0.8, 0.8]];
    let dark = 0, ok = 0;
    for (let i = 0; i < pts.length; i++) {
        let c = 0;
        try { c = f.pixel(Math.floor(W * pts[i][0]), Math.floor(H * pts[i][1])); } catch (e) { continue; }
        ok++;
        if (colors.red(c) < 28 && colors.green(c) < 28 && colors.blue(c) < 28) dark++;
    }
    return ok > 0 && dark >= Math.floor(ok * 0.85);
}

// ==================== 8. 弹窗读取 / 开窗 / 报名 / 关窗 ====================

const STRUCT_KWS = ["一键发表评论", "后开奖", "立即参与", "去完成", "任务已完成",
    "请勿离开直播间", "福袋奖品", "超级福袋"];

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

// 锚点：只信「后开奖」那一行附近的倒计时，且取与胶囊最接近的值
function pickPopupCountdown(items, pillSec) {
    let anchorY = -1;
    for (let i = 0; i < items.length; i++) {
        if (items[i].text.indexOf("后开奖") !== -1 || items[i].text.indexOf("开奖") !== -1) {
            anchorY = items[i].y; break;
        }
    }
    let anchored = [], all = [];
    for (let i = 0; i < items.length; i++) {
        let sec = parseSec(items[i].raw || items[i].text);
        if (sec < 2) continue;
        all.push(sec);
        if (anchorY > 0 && Math.abs(items[i].y - anchorY) <= Math.floor(H * 0.035)) anchored.push(sec);
    }
    if (anchored.length) {
        if (pillSec > 0) {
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
    if (pillSec > 0) return pillSec;
    if (all.length) { all.sort(function (a, b) { return a - b; }); return all[Math.floor(all.length / 2)]; }
    return 0;
}

function readPopupDetail(pillSec) {
    let top = Math.floor(H * C.popupTop), hh = Math.floor(H * C.popupH);
    let items = ocrRegion(0, top, W, hh, 1.0);
    let full = "", prizeAll = "", joinBtn = null, closeBtn = null, structHit = 0;
    for (let i = 0; i < items.length; i++) {
        let it = items[i], t = it.text;
        full += t + " ";
        if (t.indexOf("一键发表") !== -1 || t.indexOf("发表评论") !== -1) { if (!joinBtn) joinBtn = it; }
        if (t === "X" || t === "x" || t === "×") { if (!closeBtn) closeBtn = it; }
        if (!isTaskLine(t)) { let s = stripTitle(t); if (s) prizeAll += s + " "; }
    }
    for (let k = 0; k < STRUCT_KWS.length; k++) if (full.indexOf(STRUCT_KWS[k]) !== -1) structHit++;
    full = full.split(" ").join("");
    let isF = structHit >= 1 && (full.indexOf("福袋") !== -1 || full.indexOf("后开奖") !== -1 ||
        full.indexOf("一键发表评论") !== -1 || full.indexOf("请勿离开直播间") !== -1 ||
        full.indexOf("任务已完成") !== -1);
    let joined = (full.indexOf("任务已完成") !== -1 || full.indexOf("请勿离开直播间") !== -1 ||
        full.indexOf("参与成功") !== -1 || full.indexOf("已参与抽奖") !== -1 ||
        full.indexOf("失去抽奖资格") !== -1);
    if (!joined && isRealJoinedTag(full)) joined = true;
    return {
        items: items, full: full, prizeText: prizeAll.trim(),
        minSec: pickPopupCountdown(items, pillSec), isFudai: isF,
        joinBtn: joinBtn, closeBtn: closeBtn, joined: joined,
        lost: full.indexOf("失去抽奖资格") !== -1,
        fanClubBtn: (full.indexOf("加入粉丝团") !== -1 || full.indexOf("加入购物粉丝团") !== -1),
        hasCommentBtn: (full.indexOf("一键发表评论") !== -1 || full.indexOf("发表评论") !== -1 || joinBtn !== null)
    };
}

function isCouponPopup(s) {
    if (!s) return false;
    if (s.indexOf("福袋") !== -1 || s.indexOf("后开奖") !== -1) return false;
    let kws = ["满减", "立即使用", "开心收下", "去使用", "优惠券", "领券", "红包", "翻卡",
        "券后", "元券", "立减", "购物金", "权益", "非商品", "直播间内", "仅限",
        "不可用", "不支持", "请到直播间", "该权益"];
    for (let i = 0; i < kws.length; i++) if (s.indexOf(kws[i]) !== -1) return true;
    return false;
}

function isCouponX(room, x) {
    if (!room || !room.couponXs) return false;
    for (let i = 0; i < room.couponXs.length; i++) {
        let e = room.couponXs[i];
        if (!e || typeof e.x !== "number") continue;
        if (Date.now() - e.t > 10 * 60000) continue;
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
    for (let i = 0; i < kws.length; i++) if (full.indexOf(kws[i]) !== -1) return true;
    if (loose) {
        let hasC = full.indexOf("券") !== -1 || full.indexOf("红包") !== -1 || full.indexOf("满减") !== -1;
        let hasA = full.indexOf("恭喜") !== -1 || full.indexOf("去使用") !== -1 || full.indexOf("开心收下") !== -1;
        if (hasC && hasA) return true;
    }
    return false;
}

function findBottomCircleXButtonY() {
    let f = getFrame(300);
    if (!f) return -1;
    let cx = Math.floor(W * 0.5), y1 = Math.floor(H * 0.640), y2 = Math.floor(H * 0.800);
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

function closePopupSmart(aggressive, loose) {
    if (!popupStillOpen(loose)) return true;
    try {
        let n = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(60);
        if (n) {
            let b = n.bounds();
            safeClick(b.centerX(), b.centerY(), 5, true);
            pauseSleep(420);
            if (!popupStillOpen(loose)) return true;
        }
    } catch (e) { }
    let items = ocrRegion(0, Math.floor(H * 0.18), W, Math.floor(H * 0.66), 1.0);
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text;
        if (t.indexOf("我知道了") !== -1 || t.indexOf("知道了") !== -1 || t === "×" || t === "X" || t.indexOf("关闭") !== -1) {
            safeClick(items[i].x, items[i].y, 5, true);
            pauseSleep(420);
            if (!popupStillOpen(loose)) return true;
        }
    }
    let ys = [];
    let py = findBottomCircleXButtonY();
    if (py > 0) ys.push(py);
    ys.push(Math.floor(H * 0.736), Math.floor(H * 0.723), Math.floor(H * 0.750));
    for (let i = 0; i < ys.length; i++) {
        if (!popupStillOpen(loose)) return true;
        safeClick(Math.floor(W * 0.5), ys[i], 5, true);
        pauseSleep(450);
        if (!popupStillOpen(loose)) return true;
    }
    safeClick(Math.floor(W * 0.5), Math.floor(H * 0.235), 8, true);
    pauseSleep(450);
    if (!popupStillOpen(loose)) return true;
    if (aggressive) { try { back(); } catch (e) { } pauseSleep(450); }
    return !popupStillOpen(loose);
}

function closePopup() { return closePopupSmart(false); }

function ensurePopupOpen(room, bag) {
    let d0 = readPopupDetail(bag ? bag.remainSec : 0);
    if (d0.isFudai) return "OK";
    let cand = (bag && bag.x > 0) ? bag : findFudai(false, 0, room);
    if (!cand) { log("未找到福袋图标，无法开弹窗"); return "NO_ICON"; }
    let tries = [cand];
    let alt = findFudai(false, cand.x + Math.floor(W * 0.05), room);
    if (alt && Math.abs(alt.x - cand.x) > W * 0.02) tries.push(alt);
    let offs = [[0, 0], [0, Math.floor(H * 0.015)], [0, -Math.floor(H * 0.012)]];
    for (let ti = 0; ti < tries.length; ti++) {
        let c = tries[ti];
        if (isCouponX(room, c.x)) continue;
        let hitOther = false;
        for (let oi = 0; oi < offs.length; oi++) {
            waitIfPaused();
            safeClick(c.x + offs[oi][0], c.y + offs[oi][1], 5, true);
            pauseSleep(random(600, 850));
            let d = readPopupDetail(bag ? bag.remainSec : 0);
            if (d.isFudai) { room.bagX = c.x; return "OK"; }
            if (isCouponPopup(d.full)) {
                log("点到券/权益弹窗，关掉并记住 x=" + c.x);
                memoCouponX(room, c.x);
                closePopupSmart(false, true);
                hitOther = true;
                break;
            }
            if (isLoadingScreen()) pauseSleep(900);
        }
        if (hitOther) continue;
    }
    return "NO_POPUP";
}

function findJoinButtonByBand() {
    let f = getFrame(300);
    if (!f) return null;
    let y1 = Math.floor(H * 0.820), y2 = Math.floor(H * 0.965);
    let xs = [0.28, 0.38, 0.48, 0.58, 0.68];
    let bestY = -1, bestCnt = 0, step = Math.max(3, Math.floor(H * 0.0035));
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
        safeClick(b.centerX(), b.centerY(), 5, true);
        return true;
    }
    if (d && d.joinBtn) { safeClick(d.joinBtn.x, d.joinBtn.y, 5, true); return true; }
    let band = findJoinButtonByBand();
    if (band) { safeClick(band.x, band.y, 5, true); return true; }
    safeClick(Math.floor(W * 0.5), Math.floor(H * C.joinBtnY), 5, true);
    return true;
}

function clickFanClub(d) {
    for (let i = 0; i < d.items.length; i++) {
        let t = d.items[i].text;
        if (t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("加入粉丝团") !== -1) {
            log("自动加入粉丝团（消耗 1 抖币）");
            safeClick(d.items[i].x, d.items[i].y, 5, true);
            pauseSleep(1200);
            let sub = ocrRegion(0, Math.floor(H * 0.30), W, Math.floor(H * 0.42), 1.0);
            for (let k = 0; k < sub.length; k++) {
                if (sub[k].text.indexOf("确认") !== -1 || sub[k].text.indexOf("同意") !== -1) {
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
    let b = findFudai(true, 0, room);
    if (b && b.state === "joined" && isRealJoinedTag(b.tag)) return true;
    return false;
}

// ==================== 9. 奖品判定 ====================

const PRIZE_BLACK_BASE = ["竿包", "杆包", "竿袋", "杆袋", "竿架", "杆架", "支架", "炮台", "抄网", "鱼护",
    "护包", "浮漂", "漂盒", "鱼线", "线组", "主子线", "鱼钩", "饵料", "小药", "钓椅",
    "钓凳", "钓伞", "钓箱", "钓台", "竿稍", "竿梢", "漂座", "铅皮", "八字环", "鱼桶",
    "鱼篓", "毛巾", "手套", "袖套", "帽子", "防晒", "眼镜", "水杯", "头灯", "夜钓灯",
    "鸡蛋", "大米", "白酒", "洗衣液", "雨衣", "雨伞", "坐垫", "椅子", "鱼饵", "窝料", "包"];

const PRIZE_STRONG = ["钓竿", "鱼竿", "手竿", "台钓竿", "综合竿", "大物竿", "鲤竿", "鲫竿",
    "战斗竿", "路亚竿", "海竿", "矶竿", "筏竿", "中通竿", "并继竿", "振出竿",
    "溪流竿", "前打竿", "谷麦竿", "长节竿", "短节竿", "轻量竿", "超轻竿", "高碳竿"];

const PRIZE_RE = /(钓|鱼|手|台|鲤|鲫|综|大物|战斗|路亚|海|矶|筏|中通|并继|振出|溪流|前打|谷麦|长节|短节|轻量|超轻|高碳|巨物|黑坑|竞技|野钓)(竿|杆)/;

function normalizePrize(t) {
    let s = String(t || "");
    s = s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (ch) { return String.fromCharCode(ch.charCodeAt(0) - 65248); });
    s = s.replace(/[杆笮竽筀]/g, "竿");
    s = s.replace(/[：:，,。.、;；!！?？\-—_~·|\\/()（）\[\]【】"'“”‘’<>]/g, "");
    return s.replace(/\s+/g, "");
}

function judgePrize(prizeText) {
    let raw = String(prizeText || "");
    let s = normalizePrize(raw);
    let res = { target: false, reason: "", hit: "" };
    if (s.length < 1) {
        if (ST.get("unknownAsTarget", true)) { res.target = true; res.reason = "未读到奖品→按目标处理"; }
        else res.reason = "未读到奖品→跳过";
        return res;
    }
    let blacks = [];
    for (let i = 0; i < PRIZE_BLACK_BASE.length; i++) blacks.push(PRIZE_BLACK_BASE[i]);
    let extraB = String(ST.get("prizeBlackWords", "") || "").split(/[,，]/);
    for (let i = 0; i < extraB.length; i++) { let e = normalizePrize(extraB[i]); if (e.length >= 1) blacks.push(e); }
    let tailAcc = "";
    for (let i = 0; i < blacks.length; i++) {
        let b = blacks[i];
        if (b && s.length >= b.length && s.slice(s.length - b.length) === b && b.length > tailAcc.length) tailAcc = b;
    }
    if (tailAcc) { res.reason = "结尾是配件[" + tailAcc + "]"; return res; }
    let cleaned = s;
    for (let i = 0; i < blacks.length; i++) {
        let b = blacks[i];
        if (b && cleaned.indexOf(b) !== -1) cleaned = cleaned.split(b).join("|");
    }
    let whites = [];
    let extraW = String(ST.get("prizeWhiteWords", "") || "").split(/[,，]/);
    for (let i = 0; i < extraW.length; i++) { let e = normalizePrize(extraW[i]); if (e.length >= 2) whites.push(e); }
    let segs = cleaned.split("|");
    for (let i = 0; i < segs.length; i++) {
        let seg = segs[i];
        if (!seg) continue;
        for (let k = 0; k < PRIZE_STRONG.length; k++) {
            if (seg.indexOf(PRIZE_STRONG[k]) !== -1) {
                res.target = true; res.hit = PRIZE_STRONG[k]; res.reason = "强词[" + PRIZE_STRONG[k] + "]"; return res;
            }
        }
        for (let k = 0; k < whites.length; k++) {
            if (seg.indexOf(whites[k]) !== -1) {
                res.target = true; res.hit = whites[k]; res.reason = "自定义词[" + whites[k] + "]"; return res;
            }
        }
        let m = seg.match(PRIZE_RE);
        if (m) { res.target = true; res.hit = m[0]; res.reason = "结构[" + m[0] + "]"; return res; }
    }
    if (ST.get("weakRodAsTarget", true)) {
        for (let i = 0; i < segs.length; i++) {
            if (segs[i] && segs[i].indexOf("竿") !== -1) {
                res.target = true; res.hit = "竿(弱)"; res.reason = "弱命中[单个竿字]"; return res;
            }
        }
    }
    res.reason = "非目标";
    return res;
}

// ==================== 10. 房间模型 / 时间基准单调锁 ====================

function randJoinWindow() {
    let a = parseInt(ST.get("joinMinSec", 70), 10) || 70;
    let b = parseInt(ST.get("joinMaxSec", 80), 10) || 80;
    if (a > b) { let t = a; a = b; b = t; }
    return random(Math.max(10, a), Math.max(12, b));
}

function newRoom(name, slot) {
    let nm = cleanName(name) || ("直播间" + (slot + 1));
    return {
        slot: slot, name: nm, key: roomKey(nm),
        endAt: 0, bagKey: "", joinWindowSec: randJoinWindow(),
        prizeOK: null, prizeText: "",
        bagState: "UNKNOWN", noneUntil: 0, revisitNotBefore: 0,
        isJoined: false, joinedAt: 0, countedBagKey: "", winBagKey: "",
        needFanClub: false, joinFailedAt: 0, flowCount: 0, skipBagKey: "",
        bagX: 0, lastBagX: 0, couponXs: [],
        lastCheckedAt: 0, lastSeenAt: 0, drewAt: 0, visitCount: 0,
        noBagHits: 0, lastTimeTryAt: 0, arrivedAt: 0, revisitFails: 0
    };
}

function resetBag(room) {
    room.endAt = 0;
    room.bagKey = "";
    room.joinWindowSec = randJoinWindow();
    room.prizeOK = null;
    room.prizeText = "";
    room.isJoined = false;
    room.joinedAt = 0;
    room.flowCount = 0;
    room.needFanClub = false;
    room.joinFailedAt = 0;
    room.skipBagKey = "";
    room.bagState = "UNKNOWN";
}

function markRevisit(room, why) {
    let was = room.bagState;
    room.bagState = "REVISIT";
    room.lastCheckedAt = Date.now();
    room.revisitFails = (room.revisitFails || 0) + 1;
    // 指数退避：40s → 80s → 160s → 320s，上限 400s。
    // 新袋倒计时至少 5 分钟，40 秒一回访纯属来回横跳浪费。
    let backoff = Math.min(400000, 40000 * Math.pow(2, Math.max(0, room.revisitFails - 1)));
    room.revisitNotBefore = Date.now() + backoff;
    if (was !== "REVISIT") log("[" + room.name + "] 挂「待回访新福袋」：" + why + "（" + Math.round(backoff / 1000) + "s 后回访）");
}

/**
 * 【P0 修复核心】时间基准同步。
 * 铁律：倒计时进行中（endAt > now）时，任何「向上跳变」一律拒绝。
 * 只有「上一袋已经开奖 / 没有基准」时才允许建立新的 endAt。
 * 这样「福」字粘连把 00:59 读成 08:59、券图标的 05:00、活动倒计时
 * 都不可能把时间推回去 —— v17 卡死在 60 秒的根因就在这里。
 */
function syncBag(room, observedEndAt, src, now) {
    let cur = room.endAt;
    let diff = cur > 0 ? Math.round((observedEndAt - cur) / 1000) : 0;

    function startNew(why) {
        room.endAt = observedEndAt;
        room.bagKey = room.key + "#" + Math.round(observedEndAt / 1000);
        room.joinWindowSec = randJoinWindow();
        room.isJoined = false;
        room.joinedAt = 0;
        room.prizeOK = null;
        room.prizeText = "";
        room.flowCount = 0;
        room.joinFailedAt = 0;
        room.skipBagKey = "";
        room.needFanClub = false;
        room.bagState = "SEEN";
        room.lastSeenAt = now;
        room.noBagHits = 0;
        room.revisitFails = 0;
        dbg("[" + room.name + "] 新基准 " + fmtSec((observedEndAt - now) / 1000) + " (" + why + "/" + src + ")");
        return true;
    }

    if (cur <= 0 || cur <= now) {
        // 没基准 / 上一袋已结束 → 允许建新袋
        return startNew(cur <= 0 ? "建立基准" : "上一袋已结束");
    }
    // 倒计时进行中
    if (diff > 90) {
        // 只有在「刚开过奖 2 分钟内」才可能是连发的新袋
        if (room.drewAt > 0 && now - room.drewAt < 120000) return startNew("刚开奖，接受新袋");
        dbg("[" + room.name + "] 拒绝向上跳变 +" + diff + "s（" + src + " 读到的不是本袋）");
        return false;
    }
    if (diff < -90) {
        dbg("[" + room.name + "] 拒绝向下跳变 " + diff + "s（疑似券/活动倒计时）");
        return false;
    }
    if (Math.abs(diff) <= 3) {
        // 微校时：只准把开奖时刻往前提，最多提前 3 秒，绝不往后推
        if (observedEndAt < cur) room.endAt = Math.max(observedEndAt, cur - 3000);
        room.lastSeenAt = now;
        room.bagState = "SEEN";
        room.noBagHits = 0;
    }
    // 4~90s 的偏差：同一袋的 OCR 抖动，忽略，让 endAt 自然流逝
    return false;
}

/** 弹窗「后开奖」锚点校时：同样拒绝大幅覆盖 */
function applyPopupAnchor(room, sec, now) {
    if (sec < 2) return;
    let e2 = now + sec * 1000;
    if (room.endAt <= 0 || room.endAt <= now) {
        room.endAt = e2;
        if (!room.bagKey) room.bagKey = room.key + "#" + Math.round(e2 / 1000);
        room.bagState = "SEEN";
        log("[" + room.name + "] 弹窗锚点建立时间 " + fmtSec(sec));
        return;
    }
    let d = Math.round((e2 - room.endAt) / 1000);
    if (Math.abs(d) <= 20) { room.endAt = e2; dbg("[" + room.name + "] 锚点校时 " + d + "s"); }
    else if (room.drewAt > 0 && now - room.drewAt < 120000) { syncBag(room, e2, "popup", now); }
    else dbg("[" + room.name + "] 拒绝弹窗锚点覆盖（差 " + d + "s）");
}

// ==================== 11. 页内导航（固定槽位模型） ====================

function readTitle() {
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
                let sc = 0;
                if (/店$/.test(nm)) sc += 3;
                if (nm.indexOf("旗舰") !== -1 || nm.indexOf("官方") !== -1 || nm.indexOf("户外") !== -1) sc += 2;
                sc += Math.min(nm.length, 10) / 10;
                if (sc > bestScore) { bestScore = sc; best = nm; }
            }
            if (best) return canonicalTitle(best);
        }
    } catch (e) { }
    let items = ocrRegion(Math.floor(W * C.titleL), Math.floor(H * C.titleT),
        Math.floor(W * C.titleW), Math.floor(H * C.titleH), 1.35);
    let s = "";
    for (let i = 0; i < items.length; i++) {
        if (isNoiseTitle(items[i].text)) continue;
        s += items[i].text;
    }
    let nm = cleanName(s);
    if (!isPlausibleTitle(nm)) return "";
    return canonicalTitle(nm);
}

function canonicalTitle(nm) {
    if (!nm) return "";
    for (let i = 0; i < slots.length; i++) {
        if (slots[i] && sameShop(nm, slots[i].name)) return slots[i].name;
    }
    return nm;
}

function matchSlotByName(name) {
    if (!name) return -1;
    for (let i = 0; i < slots.length; i++) {
        if (slots[i] && sameShop(name, slots[i].name)) return i;
    }
    return -1;
}

function isLiveList() {
    try {
        if (textContains("正在直播").boundsInside(0, 0, W, Math.floor(H * 0.16)).findOne(50)) return true;
    } catch (e) { }
    let items = ocrRegion(Math.floor(W * 0.28), Math.floor(H * 0.028),
        Math.floor(W * 0.44), Math.floor(H * 0.062), 1.0);
    for (let i = 0; i < items.length; i++) if (items[i].text.indexOf("正在直播") !== -1) return true;
    return false;
}

function enterFirstRoomFromList() {
    let pts = [[0.25, 0.32], [0.75, 0.32], [0.25, 0.55], [0.75, 0.55]];
    for (let i = 0; i < pts.length; i++) {
        safeClick(Math.floor(W * pts[i][0]), Math.floor(H * pts[i][1]), 8, true);
        pauseSleep(1400);
        if (!isLiveList()) return true;
    }
    return false;
}

function slideOne(dirn) {
    waitIfPaused();
    let before = readTitle();
    if (popupStillOpen()) closePopupSmart(false);
    swipeOne(dirn);
    pauseSleep(random(780, 1080));
    let name = readTitle();
    if (!name || (before && sameShop(name, before))) {
        pauseSleep(650);
        name = readTitle();
    }
    return name;
}

/** 连续上滑到关注流顶部，认定为 1 号房 */
function anchorToFirst() {
    log("上滑锚定 1 号房…");
    let last = "", sameCnt = 0;
    for (let i = 0; i < 6; i++) {
        waitIfPaused();
        let here = readTitle();
        if (here && here === last) sameCnt++; else sameCnt = 0;
        last = here;
        if (sameCnt >= 1) break;
        let after = slideOne(-1);
        if (!after || (here && sameShop(after, here))) break;
    }
    curSlot = 0;
    dir = 1;
    log("锚定完成，当前视为 1 号房：" + (last || "未知"));
}

/** 去目标槽位：滑动后用店名纠正 curSlot，滑出边界自动掉头 */
function travelTo(targetSlot) {
    if (targetSlot < 0 || targetSlot >= slotCount) return false;
    if (targetSlot === curSlot) return true;
    let slid = false;
    for (let step = 0; step < 10; step++) {
        waitIfPaused();
        if (curSlot === targetSlot) {
            if (slid && slots[targetSlot]) slots[targetSlot].arrivedAt = Date.now();
            return true;
        }
        let d = targetSlot > curSlot ? 1 : -1;
        let before = curSlot;
        let after = slideOne(d);
        slid = true;
        let matched = matchSlotByName(after);
        if (matched >= 0) curSlot = matched;
        else curSlot = Math.max(0, Math.min(slotCount - 1, before + d));
        if (curSlot === before) {
            // 滑不动（边界）→ 反向试一次
            let after2 = slideOne(-d);
            let m2 = matchSlotByName(after2);
            if (m2 >= 0) curSlot = m2;
            else curSlot = Math.max(0, Math.min(slotCount - 1, before - d));
            if (curSlot === before) {
                log("⚠ 滑到关注流边界，无法前往 " + (targetSlot + 1) + " 号房");
                return false;
            }
        }
        dir = d;
    }
    if (curSlot === targetSlot && slid && slots[targetSlot]) slots[targetSlot].arrivedAt = Date.now();
    return curSlot === targetSlot;
}

/** 强刷：滑到隔壁再滑回，治「新福袋不显示」 */
function hardRefresh(targetSlot) {
    if (!ST.get("hardRefresh", true)) return;
    let d = (targetSlot >= slotCount - 1) ? -1 : 1;
    let other = Math.max(0, Math.min(slotCount - 1, targetSlot + d));
    log("强刷一次：滑到 " + (other + 1) + " 号再滑回 " + (targetSlot + 1) + " 号");
    let n1 = slideOne(d);
    let m1 = matchSlotByName(n1);
    curSlot = m1 >= 0 ? m1 : other;
    pauseSleep(500);
    let n2 = slideOne(-d);
    let m2 = matchSlotByName(n2);
    curSlot = m2 >= 0 ? m2 : targetSlot;
    pauseSleep(600);
    if (slots[targetSlot]) slots[targetSlot].arrivedAt = Date.now();   // 滑回后按新进房等待
}

// ==================== 12. 结果弹窗 ====================

function handleResult(room, force) {
    if (!room) return "NONE";
    let now = Date.now();
    if (!force) {
        if (room.endAt <= 0) return "NONE";
        if (now < room.endAt - 20000) return "NONE";
        if (now > room.endAt + 45000) return "NONE";
    }
    let knowNode = null;
    try {
        knowNode = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.85)).findOne(40);
        if (!knowNode) knowNode = descContains("我知道了").findOne(40);
    } catch (e) { }
    let items = ocrRegion(0, Math.floor(H * C.resultTop), W, Math.floor(H * C.resultH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    full = full.split(" ").join("");
    let winStrong = (full.indexOf("填写地址") !== -1 || full.indexOf("收货地址") !== -1 || full.indexOf("去填写") !== -1);
    let hasCongrats = (full.indexOf("恭喜") !== -1 || full.indexOf("获得") !== -1 || full.indexOf("中奖") !== -1);
    let couponWin = !winStrong && (full.indexOf("券") !== -1 || full.indexOf("红包") !== -1 || full.indexOf("满减") !== -1) && hasCongrats;
    if (couponWin) {
        log("[" + room.name + "] 中的是券/红包，不计中奖，快速关掉");
        closePopupSmart(false, true);
        return "COUPON";
    }
    let winWeak = (full.indexOf("立即领取") !== -1) &&
        (full.indexOf("中奖") !== -1 || full.indexOf("恭喜") !== -1 || full.indexOf("福袋") !== -1);
    let isWin = winStrong || winWeak;
    let isLose = (full.indexOf("未中奖") !== -1 || full.indexOf("好运在路上") !== -1 ||
        full.indexOf("没有中奖") !== -1 || full.indexOf("谢谢参与") !== -1 ||
        full.indexOf("等1人抽中") !== -1 || full.indexOf("差一点") !== -1);
    if (!isWin && !isLose && !knowNode) return "NONE";
    if (isWin) {
        if (!room.bagKey) room.bagKey = room.key + "#" + Math.round((room.endAt || now) / 1000);
        if (room.winBagKey !== room.bagKey) {
            room.winBagKey = room.bagKey;
            let n = (parseInt(ST.get("winCount", 0), 10) || 0) + 1;
            ST.put("winCount", n);
            refreshStatUI();
            log("🎉 中奖! [" + room.name + "] 累计 " + n + " 次，请 24 小时内到抖音领取");
            try {
                let sc = captureScreen();
                if (sc) {
                    files.ensureDir("/sdcard/WorkBuddyFudai/shots/");
                    images.save(sc, "/sdcard/WorkBuddyFudai/shots/win_" + shortName(room.name) + "_" + Date.now() + ".png");
                    sc.recycle();
                }
            } catch (e) { }
            try { device.vibrate(2000); } catch (e) { }
        }
        closePopupSmart(true);
        return "WIN";
    }
    log("[" + room.name + "] 本袋未中奖 / 结果已确认");
    closePopupSmart(true);
    return "LOSE";
}

// ==================== 13. 探测 / 观察 / 验奖品 / 报名 ====================

function probeBag(room, maxMs) {
    let now = Date.now();
    room.visitCount++;
    let enterSec = parseInt(ST.get("enterWaitSec", 12), 10) || 12;
    // 刚滑过来的房（9 秒内）即使状态是 SEEN 也按「进房等待」算：
    // 切房后福袋胶囊最短 12 秒才显示，2.6 秒的短探测根本等不到
    let fresh = !!(room.arrivedAt && (now - room.arrivedAt < 9000));
    let wait = (room.bagState === "SEEN" && room.endAt > now && !fresh) ? 2600 : enterSec * 1000;
    if (maxMs > 0 && maxMs < wait) wait = maxMs;
    let start = Date.now();
    while (Date.now() - start < wait) {
        waitIfPaused();
        let b = findFudai(false, 0, room);
        if (b) {
            pauseSleep(280);
            dropFrame();
            let b2 = findFudai(true, 0, room);
            if (b2) return b2;
            continue;
        }
        if (isLoadingScreen()) { pauseSleep(750); continue; }
        pauseSleep(480);
    }
    return null;
}

function applyObservation(room, bag, now) {
    lastFoundBagAt = now;              // 只要看到福袋就喂看门狗，避免"只显示待参与"被判超时
    if (bag.x > 0) { room.lastBagX = bag.x; if (!room.bagX) room.bagX = bag.x; }
    if (bag.remainSec >= 2) {
        syncBag(room, now + bag.remainSec * 1000, bag.src, now);
    } else if (room.bagState !== "SEEN") {
        room.bagState = "SEEN";
        room.lastSeenAt = now;
    }
    if (bag.state === "joined" && isRealJoinedTag(bag.tag) && !room.isJoined) {
        room.isJoined = true;
        room.joinedAt = now;
        countJoinOnce(room, "胶囊显示已参与");
    }
    if (bag.state === "pending" && room.isJoined && (now - room.joinedAt > 25000)) {
        log("[" + room.name + "] 胶囊仍显示「待参与」，重置报名状态准备补报");
        room.isJoined = false;
    }
}

function onNoBag(room, now) {
    room.lastCheckedAt = now;
    room.noBagHits++;
    // 【P1】连续确认才判无袋，一帧漏检绝不清 endAt / isJoined
    if (room.endAt > now && room.endAt - now > 15000) {
        room.noBagHits = 0;
        return;
    }
    if (room.noBagHits < 2) return;
    if (room.endAt > 0 && now > room.endAt + 4000 && !room.isJoined) {
        resetBag(room);
    }
    if (!room.isJoined) {
        if (room.drewAt && now - room.drewAt < 15 * 60000) markRevisit(room, "刚开过奖");
        else { room.bagState = "UNKNOWN"; room.revisitNotBefore = now + 30000; }
    }
}

/** 只在没判过奖品、且没有别的房 90 秒内要开奖时开窗验货 */
function maybeJudgePrize(room, bag, now) {
    if (room.prizeOK !== null) return;
    if (!ST.get("onlyTargetPrize", true)) { room.prizeOK = true; room.prizeText = "未开启过滤"; return; }
    if (nearestOtherEndAt(room, 90000)) { dbg("[" + room.name + "] 别的房快开奖，验奖品延后"); return; }
    let opened = ensurePopupOpen(room, bag);
    if (opened !== "OK") {
        let asTarget = ST.get("unknownAsTarget", true);
        room.prizeOK = asTarget;
        log("[" + room.name + "] 弹窗打不开(" + opened + ") → " + (asTarget ? "按目标处理" : "跳过"));
        return;
    }
    let d = readPopupDetail(bag ? bag.remainSec : 0);
    if (d.joined) {
        room.isJoined = true;
        room.joinedAt = now;
        countJoinOnce(room, "弹窗显示已报名");
        room.prizeOK = true;
        room.prizeText = "已报名";
        closePopup();
        return;
    }
    applyPopupAnchor(room, d.minSec, now);
    let fcMode = ST.get("fanClubMode", "off");
    if (d.fanClubBtn && !d.hasCommentBtn && fcMode !== "auto") {
        room.needFanClub = true;
        room.prizeOK = false;
        room.prizeText = "需粉丝团";
        log("[" + room.name + "] 只能靠加入粉丝团 → 跳过");
        closePopup();
        return;
    }
    let src = d.prizeText || d.full;
    let j = judgePrize(src);
    room.prizeOK = j.target;
    room.prizeText = (d.prizeText || "").slice(0, 24);
    log("[" + room.name + "] 奖品判定 " + (j.target ? "✅目标" : "❌非目标") + " | " + j.reason + " | " + room.prizeText);
    closePopup();
}

/**
 * 【G6】奖品已确认但没有时间基准 → 开弹窗补时间（20 秒最多一次）。
 * 场景：胶囊只显示「待参与/已参与」不带倒计时，或开窗那一刻没读到「后开奖」。
 * 不补的话房间会卡在 prizeOK=true + endAt=0 + SEEN：进不了调度候选、也不会再开窗，
 * 和 v17 的 60 秒卡死是同一类状态锁死。
 */
function maybeRefreshTime(room, bag, now) {
    if (room.prizeOK !== true || room.isJoined) return;
    if (room.endAt > now) return;
    if (now - (room.lastTimeTryAt || 0) < 20000) return;
    room.lastTimeTryAt = now;
    if (nearestOtherEndAt(room, 60000)) return;          // 别的房马上开奖，别在这耗时间
    let opened = ensurePopupOpen(room, bag);
    if (opened !== "OK") return;
    let d = readPopupDetail(bag ? bag.remainSec : 0);
    applyPopupAnchor(room, d.minSec, Date.now());
    if (d.minSec > 0) log("[" + room.name + "] 补到开奖时间 " + fmtSec(d.minSec));
    closePopup();
}

/** 报名触发：三条判据任一命中，且带死线兜底 */
function shouldJoin(room, bag, now) {
    let rem = room.endAt > now ? (room.endAt - now) / 1000 : 0;
    if (room.isJoined || room.prizeOK !== true) return { go: false, rem: rem, why: "" };
    // 已连续多轮报名失败、明确放弃的本袋，不再反复触发
    if (room.bagKey && room.skipBagKey === room.bagKey) return { go: false, rem: rem, why: "本袋已放弃" };
    let bagRem = (bag && bag.remainSec > 0) ? bag.remainSec : 0;
    let win = room.joinWindowSec;
    if (rem > 0 && rem <= win) return { go: true, rem: rem, why: "基准进入窗口" + win + "s" };
    if (bagRem > 0 && bagRem <= win) return { go: true, rem: bagRem, why: "胶囊直读进入窗口" };
    if (rem > 0 && rem <= 15) return { go: true, rem: rem, why: "⚡剩15秒死线兜底" };
    if (bagRem > 0 && bagRem <= 15) return { go: true, rem: bagRem, why: "⚡胶囊死线兜底" };
    return { go: false, rem: rem, why: "" };
}

function joinFlow(room, bag) {
    room.flowCount = (room.flowCount || 0) + 1;
    let now = Date.now();
    let rem = room.endAt > 0 ? Math.round((room.endAt - now) / 1000) : 0;
    log("▶ 报名 [" + room.name + "] 剩 " + fmtSec(rem) + " 奖品:" + (room.prizeText || "未知") + " 第" + room.flowCount + "轮");
    if (!bag) bag = findFudai(false, 0, room);
    for (let attempt = 1; attempt <= 3; attempt++) {
        waitIfPaused();
        let opened = ensurePopupOpen(room, bag);
        if (opened !== "OK") { log("第" + attempt + "次：弹窗没打开，重试"); pauseSleep(400); continue; }
        let d = readPopupDetail(bag ? bag.remainSec : 0);
        if (!d.isFudai) { log("第" + attempt + "次：不是福袋弹窗，关闭重试"); closePopup(); continue; }
        applyPopupAnchor(room, d.minSec, Date.now());
        if (d.joined) {
            room.isJoined = true; room.joinedAt = Date.now();
            countJoinOnce(room, "弹窗回读：任务已完成");
            closePopup();
            return true;
        }
        if (room.prizeOK === null && ST.get("onlyTargetPrize", true)) {
            let j = judgePrize(d.prizeText || d.full);
            room.prizeOK = j.target;
            room.prizeText = (d.prizeText || "").slice(0, 24);
            if (!j.target) { log("[" + room.name + "] 非鱼竿，放弃报名"); closePopup(); return false; }
        }
        let fcMode = ST.get("fanClubMode", "off");
        if (d.fanClubBtn && fcMode === "auto") {
            clickFanClub(d);
            let d2 = readPopupDetail(bag ? bag.remainSec : 0);
            if (d2.joined) {
                room.isJoined = true; room.joinedAt = Date.now();
                countJoinOnce(room, "加入粉丝团后回读已报名");
                closePopup();
                return true;
            }
            d = d2;
        } else if (d.fanClubBtn && !d.hasCommentBtn) {
            room.needFanClub = true;
            log("粉丝团是唯一障碍且策略=跳过 → 放弃本房");
            closePopup();
            return false;
        }
        clickJoinButton(d);
        pauseSleep(random(1500, 2100));
        if (verifyJoined(room, bag)) {
            room.isJoined = true; room.joinedAt = Date.now();
            countJoinOnce(room, "点击后回读确认");
            closePopup();
            return true;
        }
        log("第" + attempt + "次：点击后回读未通过，重试");
        closePopup();
        pauseSleep(380);
    }
    log("⚠ [" + room.name + "] 3 次报名都没通过校验（不计数、不死循环）");
    room.joinFailedAt = Date.now();
    if ((room.flowCount || 0) >= 3) {
        room.skipBagKey = room.bagKey || (room.key + "#fail" + Date.now());
        log("[" + room.name + "] 连续 3 轮失败，本袋放弃，等下一袋");
    } else {
        log("[" + room.name + "] 30 秒后再试一轮");
    }
    return false;
}

/** 锁房等开奖：有 hardStop、有紧急逃生、有补报 */
function lockUntilDraw(room) {
    if (!ST.get("lockAfterJoin", true)) {
        log("[" + room.name + "] 已报名（不锁房），交给调度器");
        return;
    }
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("🔒 锁房等开奖 [" + room.name + "] 剩 " + fmtSec(rem));
    let hardStop = Date.now() + 22 * 60 * 1000;   // 覆盖 20 分钟倒计时上限 + 报名窗口，正常 2 分钟内就出去
    while (Date.now() < hardStop) {
        waitIfPaused();
        let r = handleResult(room, false);
        if (r !== "NONE") { log("[" + room.name + "] 开奖: " + r); onDrawn(room); return; }
        // 别的房更快开奖且未报名 → 只有本房【已经开奖】（结果窗迟迟不弹）才放弃等窗；
        // 本袋还没开奖绝不弃单：已报名的稳拿奖，优先级高于赶去别房
        let urgent = nearestOtherEndAt(room, 22000);
        if (urgent && !urgent.isJoined && Date.now() > room.endAt + 3000) {
            log("[" + room.name + "] " + shortName(urgent.name) + " 即将开奖，本房已开奖，结果窗不等了");
            onDrawn(room);
            return;
        }
        let b = findFudai(true, 0, room);
        if (b) {
            if (b.remainSec >= 2) syncBag(room, Date.now() + b.remainSec * 1000, b.src, Date.now());
            if (b.state === "pending" && room.isJoined && Date.now() - room.joinedAt > 25000) {
                log("⚠ 胶囊仍为「待参与」，尝试补报");
                room.isJoined = false;
                if (joinFlow(room, b)) continue;
            }
        }
        let left = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : 0;
        if (room.endAt > 0 && Date.now() > room.endAt + 25000) break;
        if (left > 8) humanLike();
        updateFloaty((room.isJoined ? "等开奖 " : "验证中 ") + fmtSec(Math.max(0, left)));
        pauseSleep(850);
    }
    // 收尾补抓，但别的房紧急就立刻放手
    let t2 = Date.now();
    while (Date.now() - t2 < 9000) {
        if (nearestOtherEndAt(room, 25000)) break;
        if (handleResult(room, true) !== "NONE") break;
        pauseSleep(600);
    }
    if (room.isJoined && room.endAt > Date.now() + 5000) {
        log("⚠ [" + room.name + "] 锁房超时但倒计时还有 " + fmtSec((room.endAt - Date.now()) / 1000) + "，基准疑似有误，放弃本袋");
    }
    onDrawn(room);
}

function onDrawn(room) {
    room.drewAt = Date.now();
    resetBag(room);
    room.revisitFails = 0;   // 新一轮回访，退避从头计
    markRevisit(room, "本袋已开奖");
    // 默认绝不等新袋；只有用户显式打开开关、且全场没有其它已知目标时才原地看一眼
    if (ST.get("postDrawWait", false) && !anyKnownTarget(room)) {
        log("[" + room.name + "] 全场无其它目标，原地看 8 秒新袋");
        let t = Date.now();
        while (Date.now() - t < 8000) {
            let b = findFudai(true, 0, room);
            if (b && b.remainSec >= 2) {
                if (syncBag(room, Date.now() + b.remainSec * 1000, b.src, Date.now())) {
                    log("[" + room.name + "] 抓到新福袋 " + fmtSec(b.remainSec));
                    return;
                }
            }
            pauseSleep(900);
        }
    }
}

function humanLike() {
    if (!ST.get("randomLike", false)) return;
    if (Date.now() - lastLikeAt < 12000) return;
    if (random(1, 100) > 35) return;
    try { if (textContains("一键发表评论").findOne(20)) return; } catch (e) { }
    let b = findFudai(true, 0, null);
    if (b && b.remainSec > 0 && b.remainSec <= 8) return;
    lastLikeAt = Date.now();
    let bx = random(Math.floor(W * 0.32), Math.floor(W * 0.48));
    let by = random(Math.floor(H * 0.38), Math.floor(H * 0.52));
    let n = random(2, 7);
    for (let i = 0; i < n; i++) {
        try { press(bx + random(-12, 12), by + random(-12, 12), random(35, 65)); } catch (e) { }
        pauseSleep(random(80, 150));
    }
    pauseSleep(400);
}

// ==================== 14. 调度器（按你的思路：谁先开奖去谁） ====================

function nearestOtherEndAt(exceptRoom, withinSec) {
    let now = Date.now(), best = null, bestEnd = Infinity;
    for (let i = 0; i < slots.length; i++) {
        let r = slots[i];
        if (!r || (exceptRoom && r.slot === exceptRoom.slot)) continue;
        if (r.endAt <= now) continue;
        if ((r.endAt - now) / 1000 > withinSec) continue;
        if (r.endAt < bestEnd) { bestEnd = r.endAt; best = r; }
    }
    return best;
}

function anyKnownTarget(exceptRoom) {
    let now = Date.now();
    for (let i = 0; i < slots.length; i++) {
        let r = slots[i];
        if (!r || (exceptRoom && r.slot === exceptRoom.slot)) continue;
        if (r.endAt > now && r.prizeOK === true && !r.isJoined) return r;
    }
    return null;
}

function travelCostSec(targetSlot) {
    let steps = Math.abs(targetSlot - curSlot);
    // 上下滑一次约 1.7s；待回访/未知房要再等显示时间
    let r = slots[targetSlot];
    let settle = (r && r.bagState === "SEEN" && r.endAt > Date.now()) ? 3 : 12;
    if (ST.get("hardRefresh", true) && r && r.bagState === "REVISIT") settle += 4;
    return steps * 1.7 + settle;
}

function soonestKnownEndAt() {
    let now = Date.now(), best = Infinity;
    for (let i = 0; i < slots.length; i++) {
        let r = slots[i];
        if (r && r.endAt > now && r.prizeOK === true && r.endAt < best) best = r.endAt;
    }
    return best;
}

/**
 * 每轮决策。优先级：
 *   0. 当前房已报名 → 锁房
 *   1. 当前房临近报名窗口 → 绝不走
 *   2. 全局按 endAt - travelCost 排序，去最快开奖且来得及报名的房
 *   3. 冲突告警：两房开奖间隔 < 阈值时提示无法兼顾
 *   4. 目标都还远 → 空档重扫「待回访/未知」房（必须保证赶得回来）
 *   5. 否则留原地等
 */
function decide(cur, now) {
    // 0) 已报名 → 锁房
    if (cur.isJoined && cur.endAt > now - 15000) {
        return { act: "LOCK", room: cur, rem: (cur.endAt - now) / 1000, why: "已报名，锁房等开奖" };
    }
    let curRem = cur.endAt > now ? (cur.endAt - now) / 1000 : 0;
    // 1) 当前房临近窗口 → 钉住；但若有别的房更早开奖，仍要赶过去
    if (curRem > 0 && curRem <= cur.joinWindowSec + 15 && cur.prizeOK === true) {
        let earlier = false;
        for (let k = 0; k < slots.length; k++) {
            let q = slots[k];
            if (!q || q.slot === cur.slot || q.isJoined || q.prizeOK !== true) continue;
            if (q.endAt > now && q.endAt < cur.endAt - 8000) { earlier = true; break; }
        }
        if (!earlier) return { act: "STAY", room: cur, rem: curRem, why: "当前房临近报名窗口，不走" };
    }
    // 2) 收集候选
    let cands = [];
    for (let i = 0; i < slots.length; i++) {
        let r = slots[i];
        if (!r || r.prizeOK !== true || r.isJoined) continue;
        if (r.endAt <= now || (r.bagKey && r.skipBagKey === r.bagKey)) continue;
        let rem = (r.endAt - now) / 1000;
        let cost = travelCostSec(r.slot);
        // 只有「连赶过去都不够」才放弃。已经进入报名窗口（如 3房开奖后 1房剩 60s）
        // 反而是最该去的，绝不能当成来不及而过滤掉。
        if (rem <= cost + 8) continue;
        if (rem > 2700) continue;
        cands.push({ room: r, rem: rem, cost: cost, score: rem - cost, isCur: (r.slot === cur.slot) });
    }
    cands.sort(function (a, b) { return a.score - b.score; });
    // 3) 冲突告警（不强制放弃，按你的思路两间都尽量赶）
    let gap = parseInt(ST.get("conflictGapSec", 90), 10) || 90;
    if (cands.length >= 2) {
        let e1 = cands[0].room.endAt;
        for (let i = 1; i < cands.length; i++) {
            let d = Math.round((cands[i].room.endAt - e1) / 1000);
            if (d < gap) {
                dbg("⚠ 开奖冲突：" + shortName(cands[0].room.name) + " 与 " +
                    shortName(cands[i].room.name) + " 只差 " + d + "s（阈值 " + gap + "s），可能无法兼顾");
            }
        }
    }
    if (cands.length) {
        let best = cands[0];
        return { act: best.isCur ? "STAY" : "GO", room: best.room, rem: best.rem,
            why: "最近开奖 " + fmtSec(best.rem) + "，切房成本 " + Math.round(best.cost) + "s" };
    }
    // 4) 空档重扫
    if (ST.get("rescanUnknown", true)) {
        let soonest = soonestKnownEndAt();
        let slack = soonest === Infinity ? 9999 : (soonest - now) / 1000;
        let pick = null, bestScore = -1e9;
        for (let i = 0; i < slots.length; i++) {
            let r = slots[i];
            if (!r || r.slot === cur.slot) continue;
            if (r.endAt > now && r.prizeOK === true) continue;
            if (r.bagState !== "REVISIT" && r.bagState !== "UNKNOWN") continue;
            if (r.revisitNotBefore > now) continue;
            let cost = travelCostSec(r.slot);
            // 必须能来回：出去 + 等显示 + 回来 + 报名窗口 + 缓冲
            if (slack < cost * 2 + r.joinWindowSec + 25) continue;
            let stale = (now - (r.lastCheckedAt || 0)) / 1000;
            let score = (r.bagState === "REVISIT" ? 500 : 0) + stale - Math.abs(r.slot - cur.slot) * 15;
            if (score > bestScore) { bestScore = score; pick = r; }
        }
        if (pick) return { act: "RESCAN", room: pick, rem: slack,
            why: "空档补抓 " + shortName(pick.name) + "，最近目标还有 " + fmtSec(slack) };
    }
    // 5) 留原地
    return { act: "IDLE", room: cur, rem: curRem, why: "暂无已知目标，原地等新福袋" };
}

function logDecision(dec, now) {
    let parts = [];
    for (let i = 0; i < slots.length; i++) {
        let r = slots[i];
        if (!r) continue;
        let s = (i + 1) + "." + shortName(r.name) + "=";
        if (r.endAt > now) {
            s += fmtSec((r.endAt - now) / 1000);
            if (r.prizeOK === true) s += "✔";
            else if (r.prizeOK === false) s += "✘";
            else s += "?";
            if (r.isJoined) s += "已报";
        } else s += (r.bagState === "REVISIT" ? "待回访" : "未知");
        parts.push(s);
    }
    dbg("[决策] " + parts.join(" | ") + " → " + dec.act + " " +
        (dec.room ? shortName(dec.room.name) : "") + "（" + dec.why + "）");
}

// ==================== 15. 开局巡查 ====================

function setSlot(idx, name) {
    if (idx < 0 || idx >= slotCount) return null;
    let nm = cleanName(name) || ("直播间" + (idx + 1));
    if (!slots[idx]) slots[idx] = newRoom(nm, idx);
    else if (!sameShop(slots[idx].name, nm) && nm.length >= 2) slots[idx].name = nm;
    return slots[idx];
}

function discoveryPhase() {
    log("开局巡查 " + slotCount + " 间房：记录开奖时间与奖品");
    for (let i = 0; i < slotCount; i++) {
        waitIfPaused();
        let here = readTitle();
        if (!here) {
            if (isLiveList()) { enterFirstRoomFromList(); pauseSleep(1400); here = readTitle(); }
            if (!here) { pauseSleep(600); here = readTitle(); }
        }
        let room = setSlot(i, here || ("直播间" + (i + 1)));
        curSlot = i;
        log("  " + (i + 1) + " 号房: " + (here || "未识别店名"));
        let bag = probeBag(room, 0);
        if (bag) {
            applyObservation(room, bag, Date.now());
            if (room.prizeOK === null) maybeJudgePrize(room, bag, Date.now());
            log("    福袋 " + (bag.remainSec > 0 ? fmtSec(bag.remainSec) : "无时间") +
                " 奖品 " + (room.prizeOK === true ? "✅目标" : room.prizeOK === false ? "❌非目标" : "未知"));
        } else {
            room.lastCheckedAt = Date.now();
            room.bagState = "UNKNOWN";
            log("    暂未看到福袋，稍后补抓");
        }
        updateFloaty("巡查 " + (i + 1) + " 号房");
        if (i >= slotCount - 1) break;
        if (nearestOtherEndAt(null, 100000)) { log("已有房临近开奖，提前结束巡查"); break; }
        let after = slideOne(1);
        if (!after || (here && sameShop(after, here))) {
            log("到关注流边界，巡查提前结束（实际房间数 " + (i + 1) + "）");
            slotCount = i + 1;
            dir = -1;
            break;
        }
        let m = matchSlotByName(after);
        if (m >= 0 && m !== i + 1) log("⚠ 滑动后店名落在 " + (m + 1) + " 号槽位，已自动纠正");
    }
    let names = [];
    for (let i = 0; i < slotCount; i++) names.push((i + 1) + "." + (slots[i] ? slots[i].name : "?"));
    log("巡查完成：" + names.join(" / ") + "（请核对是不是你要的三间）");
}

// ==================== 16. 主循环 ====================

function mainLoop() {
    let idleMin = parseInt(ST.get("maxIdleMin", 30), 10) || 30;
    let idleMs = idleMin * 60 * 1000;
    lastFoundBagAt = Date.now();
    log("=== 开始巡查：房间 " + slotCount + " 间，报名窗口 " +
        ST.get("joinMinSec", 70) + "~" + ST.get("joinMaxSec", 80) + "s ===");

    if (ST.get("anchorOnStart", true)) anchorToFirst();
    else {
        let t0 = readTitle();
        if (t0) setSlot(0, t0);
        curSlot = 0;
    }
    discoveryPhase();

    let titleFail = 0, guard = 0;
    while (isRunning) {
        waitIfPaused();
        guard++;
        if (guard > 200000) { log("循环次数过多，安全停止"); break; }
        if (!isDouyinForeground()) { pauseSleep(800); continue; }
        if (Date.now() - lastFoundBagAt > idleMs) {
            log("连续 " + idleMin + " 分钟没看到福袋，结束运行");
            break;
        }
        if (curSlot < 0 || curSlot >= slotCount) curSlot = 0;
        let room = slots[curSlot];
        if (!room) { room = setSlot(curSlot, "直播间" + (curSlot + 1)); }
        let now = Date.now();

        // 0) 用店名纠正物理槽位（滑过头/滑错能自愈）
        let here = readTitle();
        if (here) {
            titleFail = 0;
            let m = matchSlotByName(here);
            if (m >= 0 && m !== curSlot) {
                dbg("槽位纠正 " + (curSlot + 1) + " → " + (m + 1) + "（" + shortName(here) + "）");
                curSlot = m;
                room = slots[curSlot];
            } else if (m < 0 && room && /^直播间\d$/.test(room.name)) {
                // 巡查时没认出的店名，现在认出来了 → 回填，让后续槽位纠正能工作
                room.name = cleanName(here);
                room.key = roomKey(room.name);
                dbg((curSlot + 1) + " 号槽位占位名回填为 " + room.name);
            }
        } else {
            titleFail++;
            if (isLiveList()) { enterFirstRoomFromList(); pauseSleep(1400); continue; }
            if (isLoadingScreen()) { pauseSleep(1200); continue; }
            if (popupStillOpen()) { closePopupSmart(false); pauseSleep(400); continue; }
            if (titleFail < 4) { pauseSleep(500); continue; }
            titleFail = 0;
            pauseSleep(1000);
            continue;
        }

        // 1) 开奖结果（窗口放宽到开奖前 20s ~ 后 45s）
        let rr = handleResult(room, false);
        if (rr !== "NONE") { log("[" + room.name + "] 结果 " + rr + "，立刻交给调度"); onDrawn(room); continue; }

        // 2) 探测福袋（别的房马上开奖就只做短探测）
        let urgent = nearestOtherEndAt(room, 70000);
        let bag = probeBag(room, urgent ? 1500 : 0);
        if (bag) {
            applyObservation(room, bag, Date.now());
            if (room.prizeOK === null) maybeJudgePrize(room, bag, Date.now());
            else maybeRefreshTime(room, bag, Date.now());
        } else {
            onNoBag(room, Date.now());
        }
        now = Date.now();

        // 3) 报名（多源 + 死线，最多 3 次，绝不死循环）
        let sj = shouldJoin(room, bag, now);
        if (sj.go && (now - (room.joinFailedAt || 0) > 30000)) {
            log("⚡ [" + room.name + "] " + sj.why + "，剩 " + fmtSec(sj.rem));
            if (joinFlow(room, bag)) { lockUntilDraw(room); continue; }
            log("[" + room.name + "] 报名未成功，交给调度，不在原地打转");
        }

        // 4) 已报名 → 锁房
        if (room.isJoined && room.endAt > now - 15000) { lockUntilDraw(room); continue; }

        // 5) 决策
        let dec = decide(room, now);
        logDecision(dec, now);

        if (dec.act === "LOCK") { lockUntilDraw(room); continue; }

        if (dec.act === "GO" || dec.act === "RESCAN") {
            log((dec.act === "GO" ? "→ 前往 " : "→ 补抓 ") + shortName(dec.room.name) + "（" + dec.why + "）");
            if (travelTo(dec.room.slot)) {
                if (dec.act === "RESCAN") hardRefresh(dec.room.slot);
            } else {
                log("⚠ 前往失败，原地等待下一轮");
            }
            continue;
        }

        if (dec.act === "STAY") {
            humanLike();
            updateFloaty("等窗口 " + shortName(dec.room.name) + " " + fmtSec(dec.rem));
            pauseSleep(random(1100, 1800));
            continue;
        }

        // IDLE：没有任何已知目标 → 在已知槽位之间慢慢轮巡补抓
        humanLike();
        updateFloaty("等待新福袋");
        pauseSleep(1200);
        let next = curSlot + dir;
        if (next >= slotCount) { dir = -1; next = curSlot - 1; }
        else if (next < 0) { dir = 1; next = curSlot + 1; }
        if (slotCount > 1 && next >= 0 && next < slotCount) {
            let after = slideOne(dir);
            let m = matchSlotByName(after);
            curSlot = m >= 0 ? m : next;
        } else {
            pauseSleep(1200);
        }
    }
    log("=== 巡查结束 ===");
    updateFloaty("已停止");
}

// ==================== 17. 悬浮窗 ====================

function updateFloaty(status) {
    if (status) lastFloatyStatus = status;
    renderFloaty();
}

function renderFloaty() {
    if (!floatWindow) return;
    let now = Date.now(), lines = [];
    for (let i = 0; i < slotCount && i < 6; i++) {
        let r = slots[i];
        if (!r) { lines.push((i + 1) + ". -"); continue; }
        let s = (i === curSlot ? "▶" : "") + (i + 1) + "." + dispName(r.name);
        if (r.endAt > now) {
            s += " " + fmtSec((r.endAt - now) / 1000);
            if (r.isJoined) s += "已报";
            else if (r.prizeOK === true) s += "✔";
            else if (r.prizeOK === false) s += "✘";
            else s += "?";
        } else if (r.bagState === "REVISIT") s += " 待回访";
        else s += " 未知";
        lines.push(s);
    }
    let joined = parseInt(ST.get("joinCount", 0), 10) || 0;
    let bottom = isPaused ? "已暂停(点继续)" : ("已抢:" + joined + " | " + lastFloatyStatus);
    ui.run(function () {
        try {
            if (!floatWindow) return;
            let views = [floatWindow.fwL0, floatWindow.fwL1, floatWindow.fwL2,
                floatWindow.fwL3, floatWindow.fwL4, floatWindow.fwL5];
            for (let i = 0; i < views.length; i++) {
                if (i < lines.length) { views[i].setText(lines[i]); views[i].setVisibility(0); }
                else { views[i].setText(""); views[i].setVisibility(8); }
            }
            floatWindow.fwStat.setText(bottom);
        } catch (e) { }
    });
}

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
                <vertical w="158dp" margin="0" padding="0">
                    <text text="WorkBuddy v1-Deep · 模式C" textColor="#7FD1FF" textSize="9sp" textStyle="bold" includeFontPadding="false"/>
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
        // 下移到 26%：左上角福袋胶囊在 10%~20%，悬浮窗别挡住 3 号槽位的识别
        floatWindow.setPosition(Math.floor(W * 0.58), Math.floor(H * 0.26));
        floatWindow.setTouchable(true);
        floatWindow.fwPauseBtn.on("click", function () {
            isPaused = !isPaused;
            try { floatWindow.fwPauseBtn.setText(isPaused ? "继续" : "暂停"); } catch (e) { }
            toast(isPaused ? "已暂停" : "已继续");
        });
        floatWindow.fwStopBtn.on("click", function () {
            toast("正在结束脚本...");
            isPaused = false;
            threads.start(function () { stopAll(); });
        });
    } catch (e) {
        log("悬浮窗创建失败（不影响运行）: " + e);
        floatWindow = null;
    }
}

// ==================== 18. 启动与收尾 ====================

function cleanupAll() {
    isRunning = false;
    isPaused = false;
    stopFloatyTicker();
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

function hasA11y() {
    try { if (typeof auto === "undefined") return false; if (auto.service) return true; } catch (e) { }
    try { textContains("__a11y_probe__").findOne(1); return true; } catch (e) { return false; }
}

function ensureAccessibility() {
    if (hasA11y()) { log("无障碍服务已开启"); return true; }
    log("无障碍未开启，调用 auto.waitFor() 引导开启…");
    try { auto.waitFor(); } catch (e) { }
    for (let i = 0; i < 40; i++) { if (hasA11y()) return true; sleep(500); }
    return hasA11y();
}

function saveUIConfigs() {
    ST.put("patrolMaxN", Math.max(1, Math.min(6, parseInt(ui.patrolMaxN.text(), 10) || 3)));
    let a = parseInt(ui.joinMinSec.text(), 10) || 70;
    let b = parseInt(ui.joinMaxSec.text(), 10) || 80;
    if (a > b) { let t = a; a = b; b = t; }
    ST.put("joinMinSec", Math.max(10, Math.min(180, a)));
    ST.put("joinMaxSec", Math.max(12, Math.min(180, b)));
    ST.put("enterWaitSec", Math.max(5, Math.min(30, parseInt(ui.enterWaitSec.text(), 10) || 12)));
    ST.put("conflictGapSec", Math.max(30, Math.min(240, parseInt(ui.conflictGapSec.text(), 10) || 90)));
    ST.put("maxIdleMin", Math.max(5, Math.min(180, parseInt(ui.maxIdleMin.text(), 10) || 30)));
    ST.put("anchorOnStart", ui.anchorToggle.isChecked());
    ST.put("rescanUnknown", ui.rescanToggle.isChecked());
    ST.put("hardRefresh", ui.hardRefreshToggle.isChecked());
    ST.put("postDrawWait", ui.postDrawWaitToggle.isChecked());
    ST.put("lockAfterJoin", ui.lockAfterJoinToggle.isChecked());
    ST.put("onlyTargetPrize", ui.onlyTargetToggle.isChecked());
    ST.put("prizeWhiteWords", ui.prizeWhiteWords.text().trim());
    ST.put("prizeBlackWords", ui.prizeBlackWords.text().trim());
    ST.put("unknownAsTarget", ui.unknownAsTargetToggle.isChecked());
    ST.put("weakRodAsTarget", ui.weakRodToggle.isChecked());
    ST.put("fanClubMode", ui.fcAuto.isChecked() ? "auto" : "off");
    ST.put("randomLike", ui.randomLikeToggle.isChecked());
    ST.put("debugLog", ui.debugToggle.isChecked());
}

ui.resetStatBtn.on("click", function () {
    ST.put("joinCount", 0);
    ST.put("winCount", 0);
    refreshStatUI();
    toast("统计已清零");
});

ui.openLogBtn.on("click", function () {
    if (logPath) { toast("日志: " + logPath); try { app.viewFile(logPath); } catch (e) { } }
    else toast("本次尚未生成日志");
});

ui.stopBtn.on("click", function () { stopAll(); toast("已停止"); });

ui.startBtn.on("click", function () {
    saveUIConfigs();
    if (isRunning) { toast("脚本正在运行中"); return; }
    W = device.width; H = device.height;
    if (!W || !H) { toast("获取屏幕尺寸失败"); return; }
    initLogFile();
    log("屏幕: " + W + " x " + H);
    isPaused = false;
    isRunning = true;
    slots = [];
    slotCount = parseInt(ST.get("patrolMaxN", 3), 10) || 3;
    curSlot = 0;
    dir = 1;
    for (let i = 0; i < slotCount; i++) slots.push(null);
    initFloaty();
    startFloatyTicker();
    refreshStatUI();
    toast("已启动，正在申请权限…");
    workThread = threads.start(function () {
        try {
            if (!ensureAccessibility()) { log("无障碍服务未开启，无法运行"); toast("请先开启无障碍服务"); return; }
            if (!requestScreenCapture()) { log("截屏权限被拒绝"); toast("截屏权限被拒绝"); return; }
            device.keepScreenDim();
            if (!initOcr()) { log("OCR 引擎不可用，已停止"); toast("OCR 引擎不可用"); return; }
            log("权限就绪，等待抖音到前台…");
            let waited = 0;
            while (!isDouyinForeground() && waited < 60000) {
                if (waited === 0) { log("请切到抖音直播间（最多等 60 秒）"); toast("请切到抖音直播间"); }
                sleep(500);
                waited += 500;
            }
            toast("WorkBuddy v1 开始运行");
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
