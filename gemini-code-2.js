"ui";

/**
 * 抖音鱼竿多直播间福袋助手 v5.0 (全截图校准 + 压哨报名 + 奖品过滤 + 右侧动态浮窗终极版)
 * 
 * 核心功能清单：
 * 1. [多直播间自由勾选] 支持预设并勾选 1~6 个直播间，支持 * 号通配符解决长名字截断问题
 * 2. [右侧动态悬浮窗] 位于屏幕右侧中间偏上，按勾选的直播间数量动态显示，未勾选的自动隐藏
 * 3. [蓝框全覆盖扫描] 左上角福袋扫描区扩至 X:0~55%, Y:9~22%，同时识别倒计时与“待参与/已参与”
 * 4. [鱼竿奖品过滤] 初次发现福袋自动点开弹窗，识别奖品区是否有“钓竿/竿”字样，非鱼竿自动跳过切房
 * 5. [45~60秒压哨报名+二次开窗核验] 平时只记时间比对谁先开奖；进入最后45~60秒随机压哨报名，
 *    报名后再次点开福袋核实“任务已完成/请勿离开直播间”，确认成功后原地锁房最后几十秒等开奖
 * 6. [双切房模式可选] 支持“点右上角X从关注正在直播列表进”或“上下滑动轮播最多翻N个直播间”
 * 7. [高频拟人连击点赞] 在直播间等待期间，每隔 8~16 秒随机连点 2~10 下，带微抖动偏移与真人手速间隔
 */

let storage = storages.create("fishing_rod_fudai_v5");

// 默认预设的 6 个直播间配置（取自实机截图1与10）
const DEFAULT_ROOMS = [
    { enabled: true,  name: "汉鼎官方旗舰店", matchKey: "官方*" },
    { enabled: true,  name: "汉鼎户外旗舰店", matchKey: "户外*" },
    { enabled: false, name: "沃鼎官方旗舰店", matchKey: "沃鼎*" },
    { enabled: false, name: "光威鑫东专卖店", matchKey: "光威*" },
    { enabled: false, name: "富源百川官方店", matchKey: "富源*" },
    { enabled: false, name: "备用鱼竿直播间", matchKey: "鱼竿*" }
];

function getSavedRoomConfig(idx) {
    let saved = storage.get("room_cfg_" + idx, null);
    return saved ? saved : DEFAULT_ROOMS[idx];
}

// ==================== 1. UI 可视化配置界面 ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音鱼竿福袋助手 v5.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

            {/* 一、多直播间勾选与匹配词设置 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、勾选要巡查的直播间 (匹配词支持 * 号忽略截断)" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal bg="#EEEEEE" padding="4 2">
                        <text text="启用" w="42dp" textSize="11sp" textColor="#666666"/>
                        <text text="浮窗显示名称" w="0dp" layout_weight="1.3" textSize="11sp" textColor="#666666"/>
                        <text text="画面匹配词(区分词)" w="0dp" layout_weight="1" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <checkbox id="chk0" checked="{{getSavedRoomConfig(0).enabled}}" w="42dp"/>
                        <input id="name0" text="{{getSavedRoomConfig(0).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key0" text="{{getSavedRoomConfig(0).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk1" checked="{{getSavedRoomConfig(1).enabled}}" w="42dp"/>
                        <input id="name1" text="{{getSavedRoomConfig(1).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key1" text="{{getSavedRoomConfig(1).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk2" checked="{{getSavedRoomConfig(2).enabled}}" w="42dp"/>
                        <input id="name2" text="{{getSavedRoomConfig(2).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key2" text="{{getSavedRoomConfig(2).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk3" checked="{{getSavedRoomConfig(3).enabled}}" w="42dp"/>
                        <input id="name3" text="{{getSavedRoomConfig(3).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key3" text="{{getSavedRoomConfig(3).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk4" checked="{{getSavedRoomConfig(4).enabled}}" w="42dp"/>
                        <input id="name4" text="{{getSavedRoomConfig(4).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key4" text="{{getSavedRoomConfig(4).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk5" checked="{{getSavedRoomConfig(5).enabled}}" w="42dp"/>
                        <input id="name5" text="{{getSavedRoomConfig(5).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key5" text="{{getSavedRoomConfig(5).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                </vertical>
            </card>

            {/* 二、压哨时间、切房方式与奖品过滤 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、压哨报名、奖品过滤与切房设置" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    
                    <horizontal gravity="center_vertical">
                        <text text="压哨报名区间：" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '45')}}" w="45dp" textSize="12sp"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '60')}}" w="45dp" textSize="12sp"/>
                        <text text="秒随机报名" textSize="12sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="onlyRodToggle" text="只抢鱼竿 (点开福袋检测含“钓竿/竿”才算数)" checked="{{storage.get('onlyRod', true)}}" textSize="12sp" margin="0 2"/>
                    <horizontal gravity="center_vertical">
                        <text text="奖品必含词：" textSize="12sp" w="85dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', '钓竿,鱼竿,综合竿,台钓,手竿,竿')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除配件词：" textSize="12sp" w="85dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', '竿包,支架,浮漂,鱼线,线组,鱼护,钓椅')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>

                    <Switch id="reopenVerifyToggle" text="报名后再次点开福袋确认“任务已完成”(防假报名)" checked="{{storage.get('reopenVerify', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="switchRoomToggle" text="开启多直播间智能切换 (谁快开奖就守谁)" checked="{{storage.get('switchRoom', true)}}" textSize="12sp" margin="0 2"/>

                    <text text="切换直播间与卡福袋刷新方式：" textSize="12sp" textColor="#444444" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="vertical">
                        <radio id="methodCloseList" text="方式A：点右上角X退回“正在直播”关注列表进 (推荐)" checked="{{storage.get('switchMethod', 'list') === 'list'}}" textSize="12sp"/>
                        <radio id="methodSwipeStream" text="方式B：在直播间上下滑动轮播切换" checked="{{storage.get('switchMethod', 'list') === 'swipe'}}" textSize="12sp"/>
                    </radiogroup>
                    <horizontal gravity="center_vertical">
                        <text text="上下滑最多翻：" textSize="12sp" w="95dp"/>
                        <input id="maxSwipeCount" inputType="number" text="{{storage.get('maxSwipeCount', '5')}}" w="45dp" textSize="12sp"/>
                        <text text="个直播间 | 无福袋超时：" textSize="12sp"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin', '15')}}" w="45dp" textSize="12sp"/>
                        <text text="分" textSize="12sp"/>
                    </horizontal>
                </vertical>
            </card>

            {/* 三、高频拟人点赞与统计 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、拟人连击点赞与数据看板" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="randomLikeToggle" text="在直播间偶尔随机连点 2~10 下点赞 (带手抖偏移)" checked="{{storage.get('randomLike', true)}}" textSize="12sp"/>
                    <Switch id="autoHomeToggle" text="全部下播或超时无福袋自动退回桌面息屏" checked="{{storage.get('autoHome', true)}}" textSize="12sp"/>
                    
                    <text id="statText" text="累计真实参与：0 次 | 累计中奖：0 次" textSize="13sp" textColor="#0066CC" marginTop="4"/>
                    <text id="logText" text="最近状态：等待启动..." textSize="11sp" textColor="#666666" marginTop="2"/>
                    <button id="resetStatBtn" text="清零统计与时间缓存" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                </vertical>
            </card>

            <horizontal marginTop="6">
                <button id="startBtn" text="保存并启动脚本" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
                <button id="stopBtn" text="停止运行" w="105dp" h="46dp" textSize="14sp" marginLeft="8"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局变量与资源安全回收 ====================
let workThread = null;
let floatWindow = null;
let ocrEngine = null;

function writeLog(msg) {
    let t = new Date().toTimeString().slice(0, 8);
    let line = "[" + t + "] " + msg;
    console.log(line);
    ui.run(() => {
        if (ui.logText) ui.logText.setText("最近状态：" + line);
    });
}

function refreshStatUI() {
    let j = storage.get("joinCount", 0);
    let w = storage.get("winCount", 0);
    ui.run(() => {
        if (ui.statText) ui.statText.setText("累计真实参与：" + j + " 次 | 累计中奖：" + w + " 次");
    });
}
refreshStatUI();

function cleanupResources() {
    try {
        if (workThread && workThread.isAlive()) workThread.interrupt();
    } catch (e) {}
    workThread = null;

    try {
        if (floatWindow) {
            floatWindow.close();
            floatWindow = null;
        }
    } catch (e) {}

    try {
        if (ocrEngine && typeof ocrEngine.release === "function") ocrEngine.release();
    } catch (e) {}
    ocrEngine = null;

    try {
        device.cancelKeepingAwake();
    } catch (e) {}
}

events.on("exit", function () {
    cleanupResources();
});

ui.resetStatBtn.on("click", () => {
    storage.put("joinCount", 0);
    storage.put("winCount", 0);
    storage.remove("activeRoomsCache");
    refreshStatUI();
    writeLog("统计数据与房间倒计时缓存已清零");
});

ui.stopBtn.on("click", () => {
    cleanupResources();
    writeLog("脚本已手动停止");
    toast("脚本已停止");
});

function saveUIConfigs() {
    let chkIds = [ui.chk0, ui.chk1, ui.chk2, ui.chk3, ui.chk4, ui.chk5];
    let nameIds = [ui.name0, ui.name1, ui.name2, ui.name3, ui.name4, ui.name5];
    let keyIds = [ui.key0, ui.key1, ui.key2, ui.key3, ui.key4, ui.key5];

    for (let i = 0; i < 6; i++) {
        storage.put("room_cfg_" + i, {
            enabled: chkIds[i].isChecked(),
            name: nameIds[i].text().trim() || ("直播间" + (i + 1)),
            matchKey: keyIds[i].text().trim() || ("直播间" + (i + 1))
        });
    }

    let minS = parseInt(ui.joinMinSec.text().trim()) || 45;
    let maxS = parseInt(ui.joinMaxSec.text().trim()) || 60;
    if (minS > maxS) { let tmp = minS; minS = maxS; maxS = tmp; }

    storage.put("joinMinSec", minS);
    storage.put("joinMaxSec", maxS);
    storage.put("onlyRod", ui.onlyRodToggle.isChecked());
    storage.put("prizeWhiteWords", ui.prizeWhiteWords.text().trim());
    storage.put("prizeBlackWords", ui.prizeBlackWords.text().trim());
    storage.put("reopenVerify", ui.reopenVerifyToggle.isChecked());
    storage.put("switchRoom", ui.switchRoomToggle.isChecked());
    storage.put("switchMethod", ui.methodSwipeStream.isChecked() ? "swipe" : "list");
    storage.put("maxSwipeCount", parseInt(ui.maxSwipeCount.text().trim()) || 5);
    storage.put("maxIdleMin", parseInt(ui.maxIdleMin.text().trim()) || 15);
    storage.put("randomLike", ui.randomLikeToggle.isChecked());
    storage.put("autoHome", ui.autoHomeToggle.isChecked());
}

ui.startBtn.on("click", () => {
    saveUIConfigs();

    if (workThread && workThread.isAlive()) {
        toast("脚本已在运行中！");
        return;
    }

    workThread = threads.start(function () {
        try {
            auto.waitFor();
            if (!requestScreenCapture()) {
                toast("请求截屏权限失败");
                return;
            }
            device.keepScreenDim();
            initOcrEngine();
            initRightSideFloaty();
            toast("已启动！请切换到抖音直播间");
            sleep(2000);
            runMultiRoomEngine();
        } catch (err) {
            writeLog("异常终止: " + err);
        } finally {
            cleanupResources();
        }
    });
});

// ==================== 3. 右侧中间偏上动态悬浮窗 ====================

function initRightSideFloaty() {
    floatWindow = floaty.rawWindow(
        <frame bg="#B8000000" padding="7" cornerRadius="7dp">
            <vertical w="142dp">
                <text text="当前直播间：" textColor="#CCCCCC" textSize="10sp"/>
                <text id="fwCurName" text="正在识别..." textColor="#00FF7F" textSize="11sp" textStyle="bold" maxLines="1" ellipsize="end"/>
                <view bg="#44FFFFFF" h="1px" w="*" margin="0 3dp"/>
                <text id="fwRoomsList" text="" textColor="#FFFFFF" textSize="10sp" lineSpacingMultiplier="1.15"/>
                <view bg="#44FFFFFF" h="1px" w="*" margin="0 3dp"/>
                <text id="fwBottomStat" text="已抢:0次 | 待机" textColor="#FFD700" textSize="9sp" maxLines="1" ellipsize="end"/>
            </vertical>
        </frame>
    );
    // 放置在屏幕右边、中间靠上位置 (X: 60% W, Y: 22% H)，彻底避开顶部标题OCR与左上福袋OCR
    floatWindow.setPosition(Math.floor(device.width * 0.60), Math.floor(device.height * 0.22));
    floatWindow.setTouchable(false);
}

function updateRightSideFloaty(curSniffedTitle, activeRooms, actionStatus) {
    if (!floatWindow) return;
    let now = Date.now();
    let lines = [];

    // 严格按用户勾选的直播间数量渲染，未勾选的不在 activeRooms 中，自动为空不显示
    for (let i = 0; i < activeRooms.length; i++) {
        let r = activeRooms[i];
        lines.push((i + 1) + "、" + r.name);

        let timeLine = "待检测";
        if (!r.isLive) {
            timeLine = "已下播";
        } else if (r.currentBagEndAt > now) {
            let rem = Math.max(0, Math.round((r.currentBagEndAt - now) / 1000));
            let mm = Math.floor(rem / 60);
            let ss = rem % 60;
            let fmt = (mm < 10 ? "0" + mm : mm) + ":" + (ss < 10 ? "0" + ss : ss);

            if (r.isJoined) {
                timeLine = fmt + " (已报名锁房)";
            } else if (r.isBadPrize) {
                timeLine = fmt + " (非鱼竿跳过)";
            } else {
                timeLine = fmt + " (压哨:" + r.targetJoinSec + "s)";
            }
        } else {
            timeLine = "暂无福袋";
        }
        lines.push(timeLine);
    }

    let joinCount = storage.get("joinCount", 0);
    let listText = lines.join("\n");

    ui.run(() => {
        if (!floatWindow) return;
        floatWindow.fwCurName.setText(curSniffedTitle || "未知直播间");
        floatWindow.fwRoomsList.setText(listText);
        floatWindow.fwBottomStat.setText("已抢:" + joinCount + "次 | " + (actionStatus || "运行中"));
    });
}

// ==================== 4. AutoJs6 v6.8.0 OCR 与防风控拟人交互 ====================

function initOcrEngine() {
    try {
        if (typeof ocr !== "undefined" && ocr.mlkit) {
            ocr.mode = "mlkit";
            ocrEngine = ocr.mlkit;
            return;
        }
        if (typeof $ocr !== "undefined" && typeof $ocr.create === "function") {
            ocrEngine = $ocr.create({ models: "default" });
            return;
        }
        if (typeof ocr !== "undefined" && typeof ocr.detect === "function") {
            ocrEngine = ocr;
        }
    } catch (e) {
        writeLog("OCR初始化异常: " + e);
    }
}

function recognizeRegion(left, top, width, height) {
    let clip = null;
    try {
        let screen = captureScreen();
        if (!screen) return [];
        let sw = screen.getWidth();
        let sh = screen.getHeight();
        let safeL = Math.max(0, Math.min(sw - 10, Math.floor(left)));
        let safeT = Math.max(0, Math.min(sh - 10, Math.floor(top)));
        let safeW = Math.min(sw - safeL, Math.floor(width));
        let safeH = Math.min(sh - safeT, Math.floor(height));

        clip = images.clip(screen, safeL, safeT, safeW, safeH);
        if (!clip) return [];

        let raw = [];
        if (ocrEngine && typeof ocrEngine.detect === "function") {
            raw = ocrEngine.detect(clip) || [];
        } else if (typeof ocr !== "undefined" && typeof ocr.detect === "function") {
            raw = ocr.detect(clip) || [];
        }

        let out = [];
        for (let i = 0; i < raw.length; i++) {
            let it = raw[i];
            if (!it) continue;
            let txt = it.label || it.text || "";
            if (txt && it.bounds) {
                out.push({ text: String(txt).trim(), bounds: it.bounds });
            }
        }
        return out;
    } catch (e) {
        return [];
    } finally {
        if (clip) {
            try { clip.recycle(); } catch (e) {}
        }
    }
}

// 防风控点击（正负5~15像素随机偏移，1.5~3.5秒随机停顿，小图标可限幅）
function safeClick(x, y, customMaxOffset) {
    let maxOff = customMaxOffset || 12;
    let minOff = Math.min(5, maxOff);
    let ox = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let oy = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let tx = Math.max(10, Math.min(device.width - 10, Math.floor(x + ox)));
    let ty = Math.max(10, Math.min(device.height - 10, Math.floor(y + oy)));

    press(tx, ty, random(45, 95));
    sleep(random(1500, 3500));
}

/**
 * 升级版拟人连击点赞：
 * 随机连点 2~10 下（双击算1赞，三击算2赞...），每一击间隔 75~140ms，每次落点微漂移 ±3~9 像素
 */
function humanBurstLike() {
    if (!storage.get("randomLike", true)) return;
    // 在直播间停留轮询时，约 60% 概率触发一轮连击点赞
    if (random(1, 100) > 60) return;

    let W = device.width;
    let H = device.height;
    // 限定在主播身体安全区域 (X: 35%~56% W, Y: 40%~55% H)，避开左侧商品列、右侧浮窗和底部弹幕
    let curX = random(Math.floor(W * 0.35), Math.floor(W * 0.56));
    let curY = random(Math.floor(H * 0.40), Math.floor(H * 0.55));

    let tapCount = random(2, 10);
    for (let i = 0; i < tapCount; i++) {
        // 每一击在上一次落点附近发生微小的手指抖动偏移 (±3~9 px)
        let driftX = (random(0, 1) === 0 ? 1 : -1) * random(3, 9);
        let driftY = (random(0, 1) === 0 ? 1 : -1) * random(3, 9);
        curX = Math.max(Math.floor(W * 0.30), Math.min(Math.floor(W * 0.58), curX + driftX));
        curY = Math.max(Math.floor(H * 0.36), Math.min(Math.floor(H * 0.58), curY + driftY));

        press(curX, curY, random(35, 68));

        // 模拟真人拇指连续快速点击的时间间隔：75~140ms（第5下之后偶发一次 160~220ms 手指换气停顿）
        if (i > 4 && random(1, 10) <= 3) {
            sleep(random(160, 220));
        } else {
            sleep(random(75, 140));
        }
    }
    sleep(random(1200, 2500));
}

// ==================== 5. 通配符匹配、真名嗅探与房间队列管理 ====================

// 支持带 * 号的模糊匹配（例如 "官方*" 或 "汉鼎*户外"），解决直播间名字过长显示不全问题
function isWildcardMatch(textStr, patternStr) {
    if (!textStr || !patternStr) return false;
    let cleanText = textStr.replace(/\s+/g, "");
    let parts = patternStr.split("*").map(s => s.trim()).filter(s => s.length > 0);
    if (parts.length === 0) return false;

    let pos = 0;
    for (let i = 0; i < parts.length; i++) {
        let idx = cleanText.indexOf(parts[i], pos);
        if (idx === -1) return false;
        pos = idx + parts[i].length;
    }
    return true;
}

function generateRandomJoinSec() {
    let minS = storage.get("joinMinSec", 45);
    let maxS = storage.get("joinMaxSec", 60);
    return random(minS, maxS);
}

function buildActiveRooms() {
    let list = [];
    for (let i = 0; i < 6; i++) {
        let cfg = getSavedRoomConfig(i);
        if (cfg && cfg.enabled) {
            list.push({
                slotIdx: i,
                name: cfg.name,
                matchKey: cfg.matchKey,
                currentBagEndAt: 0,
                targetJoinSec: generateRandomJoinSec(),
                inspectedBagId: "",
                isJoined: false,
                isBadPrize: false,
                lastWinBagId: "",
                lastEnterAt: 0,
                noBagPolls: 0,
                failEnterCount: 0,
                isLive: true
            });
        }
    }
    // 若用户一个都没勾，默认保底启用第1个
    if (list.length === 0) {
        let c0 = getSavedRoomConfig(0);
        list.push({
            slotIdx: 0,
            name: c0.name,
            matchKey: c0.matchKey,
            currentBagEndAt: 0,
            targetJoinSec: generateRandomJoinSec(),
            inspectedBagId: "",
            isJoined: false,
            isBadPrize: false,
            lastWinBagId: "",
            lastEnterAt: 0,
            noBagPolls: 0,
            failEnterCount: 0,
            isLive: true
        });
    }
    return list;
}

function computeBagId(roomName, endTimestampMs) {
    if (!endTimestampMs || endTimestampMs <= 0) return roomName + "_none";
    let bucket = Math.round(endTimestampMs / 35000);
    return roomName + "_b_" + bucket;
}

/**
 * 实时嗅探左上角真实直播间名称（修复图12房间名错位问题）
 * 扫描区域：X: 10% ~ 54% W, Y: 3.5% ~ 9.5% H
 */
function sniffCurrentRoom(W, H, activeRooms) {
    let roiL = Math.floor(W * 0.10);
    let roiT = Math.floor(H * 0.035);
    let roiW = Math.floor(W * 0.44);
    let roiH = Math.floor(H * 0.06);

    // 1. 先检查各个已启用房间的匹配词是否在顶部无障碍节点中
    for (let i = 0; i < activeRooms.length; i++) {
        let r = activeRooms[i];
        let coreWord = r.matchKey.replace(/\*/g, "").trim();
        if (!coreWord) continue;
        let node = textContains(coreWord).boundsInside(0, 0, Math.floor(W * 0.65), Math.floor(H * 0.11)).findOne(150) ||
                   descContains(coreWord).boundsInside(0, 0, Math.floor(W * 0.65), Math.floor(H * 0.11)).findOne(150);
        if (node) {
            return { matchedIdx: i, displayTitle: r.name };
        }
    }

    // 2. 局部 OCR 读取左上角真实直播间名字
    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let combinedTitle = res.map(it => it.text).join("");

    for (let i = 0; i < activeRooms.length; i++) {
        if (isWildcardMatch(combinedTitle, activeRooms[i].matchKey)) {
            return { matchedIdx: i, displayTitle: activeRooms[i].name };
        }
    }

    // 若当前在未配置的直播间（如滑动轮播途经其他房间），返回画面真实读到的前8个字
    let rawShort = combinedTitle ? (combinedTitle.slice(0, 8) + "..") : "";
    return { matchedIdx: -1, displayTitle: rawShort };
}

// ==================== 6. 多直播间主引擎（侦察比时 + 45~60s压哨报名） ====================

function runMultiRoomEngine() {
    let W = device.width;
    let H = device.height;
    let activeRooms = buildActiveRooms();
    let curIdx = 0;
    let curSniffedTitle = activeRooms[0].name;

    const MIN_STAY_MS = 22000;
    const SWITCH_COOLDOWN_MS = 25000;
    let lastSwitchAt = 0;
    let lastFoundBagGlobalAt = Date.now();

    activeRooms[curIdx].lastEnterAt = Date.now();
    waitRoomReadyAndScan(activeRooms[curIdx], activeRooms, W, H);

    while (true) {
        let switchEnabled = storage.get("switchRoom", true) && (activeRooms.length > 1);
        let maxIdleMs = storage.get("maxIdleMin", 15) * 60 * 1000;

        // 0. 全局超时无福袋退回桌面
        if (Date.now() - lastFoundBagGlobalAt > maxIdleMs) {
            writeLog("连续 " + storage.get("maxIdleMin", 15) + " 分钟无福袋，自动退回桌面");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "超时回桌面");
            if (storage.get("autoHome", true)) {
                home();
                device.cancelKeepingAwake();
            }
            break;
        }

        // 1. 实时嗅探顶部直播间名字，自动纠正当前所在房间索引
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.matchedIdx !== -1) {
            curIdx = sniff.matchedIdx;
            curSniffedTitle = activeRooms[curIdx].name;
        } else if (sniff.displayTitle) {
            curSniffedTitle = sniff.displayTitle;
        }
        let curRoom = activeRooms[curIdx];

        // 2. 清理可能弹出的“未中奖/我知道了”或中奖弹窗
        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            updateRightSideFloaty(curSniffedTitle, activeRooms, "开奖已清理");
            sleep(random(4000, 7000));
        }

        // 3. 检测当前直播间是否下播
        if (checkIsStreamClosed()) {
            writeLog(curRoom.name + " 已下播");
            curRoom.isLive = false;
            curRoom.currentBagEndAt = 0;
            curRoom.isJoined = false;

            let nextIdx = pickNextRoomToVisit(activeRooms, curIdx);
            if (switchEnabled && nextIdx !== -1) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, "下播切房");
                if (switchRoomDispatcher(activeRooms[nextIdx], activeRooms, W, H)) {
                    curIdx = nextIdx;
                    lastSwitchAt = Date.now();
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyAndScan(activeRooms[curIdx], activeRooms, W, H);
                    continue;
                }
            } else if (storage.get("autoHome", true)) {
                home();
                device.cancelKeepingAwake();
                break;
            }
        }

        // 4. 扫描左上角福袋（横向 0~55% W，覆盖图14/17蓝框，兼容“待参与/已参与”文字）
        updateRightSideFloaty(curSniffedTitle, activeRooms, "扫描左上福袋");
        let topBag = findTopLeftFudai(W, H);

        if (topBag) {
            lastFoundBagGlobalAt = Date.now();
            curRoom.noBagPolls = 0;

            // 若左上角直接读出了倒计时秒数，更新当前房间开奖时间
            if (topBag.remainSec > 3) {
                curRoom.currentBagEndAt = Date.now() + topBag.remainSec * 1000;
            }

            // 如果之前记录的福袋已过期，重置本房间福袋状态并生成新的 45~60s 随机压哨秒数
            if (curRoom.currentBagEndAt > 0 && Date.now() > curRoom.currentBagEndAt + 5000) {
                resetRoomBagState(curRoom);
            }

            let curBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
            let needOpenInspect = (curRoom.inspectedBagId !== curBagId) || (topBag.remainSec === 0 && curRoom.currentBagEndAt <= Date.now());
            let remSecNow = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 999;

            // 判断是否已进入 45~60 秒压哨报名窗口（或刚进房发现剩余时间已 <= targetJoinSec）
            let inLastMinuteWindow = (!curRoom.isJoined && !curRoom.isBadPrize && remSecNow <= curRoom.targetJoinSec && remSecNow > 2);

            if (needOpenInspect || inLastMinuteWindow) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, inLastMinuteWindow ? "压哨点福袋" : "点开看奖品");
                // 点击左上角福袋打开底部弹窗
                safeClick(topBag.x, topBag.y, 6);
                inspectAndJoinInsidePopup(W, H, curRoom);
                refreshStatUI();
            }
        } else {
            curRoom.noBagPolls += 1;
            if (Date.now() > curRoom.currentBagEndAt) {
                resetRoomBagState(curRoom);
            }
            updateRightSideFloaty(curSniffedTitle, activeRooms, "无福袋(" + curRoom.noBagPolls + "/3)");
        }

        // 5. 多直播间核心调度：谁快开奖就守谁 / 压哨锁房 / 非鱼竿秒切
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;

        // 5.1 若当前房间已完成压哨报名（最后几十秒），或者距离压哨窗口只剩不到 25 秒（即总剩余 < 80秒）：
        // 锁定在当前房间守候，绝不切走！
        if (curRoom.isLive && !curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= curRoom.targetJoinSec + 25)) {
            humanBurstLike();
            let waitMs = (remSec <= curRoom.targetJoinSec + 10) ? random(3000, 5000) : random(8000, 11000);
            let modeStr = curRoom.isJoined ? ("已报名等开奖:" + remSec + "s") : ("守候压哨:" + remSec + "s");
            updateRightSideFloaty(curSniffedTitle, activeRooms, modeStr);
            sleep(waitMs);
            continue;
        }

        // 5.2 若当前福袋不是鱼竿（isBadPrize），或者连续 3 次没检测到福袋，或者当前福袋时间还很长（> 85秒）：
        // 评估是否切往其他直播间，或在当前房间刷新
        let stayTime = now - curRoom.lastEnterAt;
        let cooldownOk = (now - lastSwitchAt >= SWITCH_COOLDOWN_MS);

        if (curRoom.isBadPrize || curRoom.noBagPolls >= 3 || (remSec > curRoom.targetJoinSec + 30 && stayTime >= MIN_STAY_MS)) {
            if (curRoom.noBagPolls >= 3) curRoom.noBagPolls = 0;

            let bestNextIdx = pickBestRoomByCountdown(activeRooms, curIdx);
            if (switchEnabled && bestNextIdx !== -1 && (curRoom.isBadPrize || cooldownOk)) {
                writeLog("切换巡查 -> " + activeRooms[bestNextIdx].name);
                updateRightSideFloaty(curSniffedTitle, activeRooms, "切往:" + activeRooms[bestNextIdx].name);
                if (switchRoomDispatcher(activeRooms[bestNextIdx], activeRooms, W, H)) {
                    curIdx = bestNextIdx;
                    lastSwitchAt = Date.now();
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyAndScan(activeRooms[curIdx], activeRooms, W, H);
                    continue;
                }
            } else if (!switchEnabled && curRoom.noBagPolls === 0 && remSec === 0) {
                // 单房间模式下连续 3 次无福袋，执行同房间上下滑或重进刷新
                updateRightSideFloaty(curSniffedTitle, activeRooms, "刷新卡福袋");
                refreshCurrentRoom(curRoom, activeRooms, W, H);
                continue;
            }
        }

        // 6. 停留期间执行高频拟人连击点赞 (2~10下)
        humanBurstLike();

        // 7. 8~12 秒随机轮询间隔
        let pollMs = random(8000, 12000);
        updateRightSideFloaty(curSniffedTitle, activeRooms, Math.round(pollMs / 1000) + "s后轮询");
        sleep(pollMs);
    }
}

function resetRoomBagState(room) {
    room.currentBagEndAt = 0;
    room.inspectedBagId = "";
    room.isJoined = false;
    room.isBadPrize = false;
    room.targetJoinSec = generateRandomJoinSec();
}

// 从多直播间队列中选出最值得去的下一个直播间（优先去还没探查过的，或倒计时更近的）
function pickBestRoomByCountdown(activeRooms, curIdx) {
    let now = Date.now();
    let curRoom = activeRooms[curIdx];
    let curRem = curRoom.currentBagEndAt > now ? (curRoom.currentBagEndAt - now) / 1000 : 9999;

    // 1. 优先找其它有鱼竿福袋、尚未过期、且距离开奖比当前房间更近（至少留 25 秒路程时间）的房间
    let soonestIdx = -1;
    let soonestRem = curRoom.isBadPrize ? 9999 : (curRem - 20);

    for (let i = 0; i < activeRooms.length; i++) {
        if (i === curIdx) continue;
        let r = activeRooms[i];
        if (!r.isLive || r.failEnterCount >= 3 || r.isBadPrize) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            if (rem > 25 && rem < soonestRem) {
                soonestRem = rem;
                soonestIdx = i;
            }
        }
    }
    if (soonestIdx !== -1) return soonestIdx;

    // 2. 其次找尚未探查过（currentBagEndAt === 0）且距离上次进入已超过 45 秒的房间去侦察时间
    for (let i = 1; i < activeRooms.length; i++) {
        let idx = (curIdx + i) % activeRooms.length;
        let r = activeRooms[idx];
        if (!r.isLive || r.failEnterCount >= 3) continue;
        if (r.currentBagEndAt <= now && (now - r.lastEnterAt > 45000)) {
            return idx;
        }
    }
    return -1;
}

function pickNextRoomToVisit(activeRooms, curIdx) {
    for (let i = 1; i < activeRooms.length; i++) {
        let idx = (curIdx + i) % activeRooms.length;
        if (activeRooms[idx].isLive && activeRooms[idx].failEnterCount < 3) return idx;
    }
    return -1;
}

// ==================== 7. 左上角蓝框全覆盖识别与弹窗内奖品/压哨核验 ====================

/**
 * 扫描左上角福袋（横向 X: 0~55% W, 纵向 Y: 9%~22% H）
 * 完整覆盖：第1图标位置、第2图标位置、以及图14/17蓝框被挤到屏幕中间的位置
 * 同时支持识别 "04:27" 倒计时以及图15/16的 "待参与" / "已参与" 状态字样
 */
function findTopLeftFudai(W, H) {
    let timeReg = /(\d{2})\s*[:：]\s*(\d{2})/;
    let roiL = 0;
    let roiT = Math.floor(H * 0.09);
    let roiW = Math.floor(W * 0.55);
    let roiH = Math.floor(H * 0.13);

    // 1. 优先尝试无障碍节点查找倒计时
    let node = descMatches(timeReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(200) ||
               textMatches(timeReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(200);
    if (node) {
        let b = node.bounds();
        let txt = node.desc() || node.text() || "";
        let m = txt.match(timeReg);
        let sec = m ? (parseInt(m[1]) * 60 + parseInt(m[2])) : 0;
        if (sec > 3) {
            return { x: b.centerX(), y: b.centerY() - 20, remainSec: sec, tag: "TIMER" };
        }
    }

    // 2. 局部 OCR 扫描左上角 0~55% 区域
    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let statusFallback = null;

    for (let i = 0; i < res.length; i++) {
        let item = res[i];
        let t = item.text;
        let m = t.match(timeReg);
        if (m) {
            let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
            // 过滤开奖结束停留在 00:00 的旧图标
            if (sec > 3) {
                return {
                    x: item.bounds.centerX(),
                    y: item.bounds.centerY() + roiT - 20,
                    remainSec: sec,
                    tag: "TIMER"
                };
            }
        }
        // 兼容图15、图16左上角轮播显示“待参与”、“已参与”、“参与成功”
        if (t.indexOf("待参与") !== -1 || t.indexOf("已参与") !== -1 || t.indexOf("参与成功") !== -1) {
            statusFallback = {
                x: item.bounds.centerX(),
                y: item.bounds.centerY() + roiT - 20,
                remainSec: 0,
                tag: t
            };
        }
    }
    return statusFallback;
}

/**
 * 点开福袋后的弹窗全功能处理：
 * 1. 读取弹窗内精确倒计时（"03 : 02 后开奖"）
 * 2. 校验奖品名称是否含“钓竿/竿”（非鱼竿标记为 isBadPrize 并关闭弹窗）
 * 3. 若未到 45~60s 压哨时间，只记录时间并关闭弹窗
 * 4. 若已到 45~60s 压哨时间，点击“一键发表评论”，随后重新点开福袋二次验证“任务已完成/请勿离开直播间”
 */
function inspectAndJoinInsidePopup(W, H, curRoom) {
    let popTop = Math.floor(H * 0.48);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.48));
    if (!res || res.length === 0) return;

    let timeReg = /(\d{2})\s*[:：]\s*(\d{2})/;
    let fullPopupText = "";
    let prizeAreaText = "";

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        let absY = res[i].bounds.centerY() + popTop;
        fullPopupText += txt + " ";

        // 奖品名称位于屏幕高度 56% ~ 76% 之间（如图4“汉鼎鱼竿综合竿3.6米”、图8“汉鼎 高碳台钓 综合钓竿3.6米一支”）
        if (absY >= H * 0.56 && absY <= H * 0.76) {
            prizeAreaText += txt + " ";
        }

        let m = txt.match(timeReg);
        if (m) {
            let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
            if (sec > 0) {
                curRoom.currentBagEndAt = Date.now() + sec * 1000;
            }
        }
    }

    let curBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
    curRoom.inspectedBagId = curBagId;

    // 1. 先检查弹窗内是否已经显示“任务已完成”或“请勿离开直播间”（已报名状态）
    if (fullPopupText.indexOf("任务已完成") !== -1 || fullPopupText.indexOf("请勿离开直播间") !== -1 || fullPopupText.indexOf("失去抽奖资格") !== -1) {
        if (!curRoom.isJoined) {
            curRoom.isJoined = true;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("弹窗核实已报名 [" + curRoom.name + "]，统计+1");
        }
        // 点击上方空白处收起弹窗
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    // 2. 鱼竿奖品过滤检查（仅在开启“只抢鱼竿”且识别到了“福袋奖品/参考价值/免费购”弹窗时执行）
    if (storage.get("onlyRod", true) && (fullPopupText.indexOf("福袋") !== -1 || fullPopupText.indexOf("参考价值") !== -1 || fullPopupText.indexOf("免费购") !== -1)) {
        if (!checkIsTargetFishingRod(prizeAreaText)) {
            curRoom.isBadPrize = true;
            writeLog("过滤非鱼竿福袋 [" + prizeAreaText.trim() + "]，跳过该轮");
            safeClick(W * 0.5, H * 0.25, 12);
            return;
        } else {
            curRoom.isBadPrize = false;
            writeLog("确认为目标鱼竿奖品: " + prizeAreaText.trim().slice(0, 16));
        }
    }

    // 3. 判断剩余时间是否已进入 45~60 秒随机压哨报名窗口
    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;

    if (remainSec > curRoom.targetJoinSec) {
        // 还没到最后 45~60 秒压哨区间：先不点报名，关掉弹窗继续巡查或等待！
        writeLog("剩余 " + remainSec + "s (将在 " + curRoom.targetJoinSec + "s 压哨报名)，先收起弹窗");
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    // 4. 已进入 45~60 秒压哨区间（或刚发现时已不足 60 秒）：立即寻找“一键发表评论”点击报名！
    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("一键发表评论") !== -1 || txt.indexOf("发表评论") !== -1 || txt.indexOf("一键发评论") !== -1 || txt.indexOf("参与福袋") !== -1) {
            let btnX = res[i].bounds.centerX();
            let btnY = res[i].bounds.centerY() + popTop;
            writeLog("压哨时间到(" + remainSec + "s)，点击: " + txt);
            safeClick(btnX, btnY, 12);

            // 检查是否弹出新店铺的“同意并加入店铺会员”或二级“发送”按钮
            handlePossibleSecondaryPrompt(W, H);

            // 5. 【核心防假报名】重新点开左上角福袋，二次验证底部是否变成“任务已完成 / 请勿离开直播间”
            if (storage.get("reopenVerify", true)) {
                sleep(1200);
                let bagAgain = findTopLeftFudai(W, H);
                if (bagAgain) {
                    writeLog("二次点开福袋核实是否报名成功...");
                    safeClick(bagAgain.x, bagAgain.y, 6);
                    let verifyRes = recognizeRegion(0, Math.floor(H * 0.65), W, Math.floor(H * 0.32));
                    let verifyText = verifyRes.map(r => r.text).join(" ");

                    if (verifyText.indexOf("任务已完成") !== -1 || verifyText.indexOf("请勿离开直播间") !== -1 || verifyText.indexOf("等待开奖") !== -1) {
                        curRoom.isJoined = true;
                        storage.put("joinCount", storage.get("joinCount", 0) + 1);
                        writeLog("✅ 二次开窗核验通过：任务已完成！统计+1");
                        safeClick(W * 0.5, H * 0.25, 12);
                    } else {
                        writeLog("⚠️ 二次核验发现仍未报名，将在下一轮重试");
                        safeClick(W * 0.5, H * 0.25, 12);
                    }
                }
            } else {
                curRoom.isJoined = true;
                storage.put("joinCount", storage.get("joinCount", 0) + 1);
            }
            return;
        }
    }

    // 若未找到报名按钮，收起弹窗
    safeClick(W * 0.5, H * 0.25, 12);
}

// 校验奖品文本是否包含“钓竿/竿”白名单且非纯配件黑名单
function checkIsTargetFishingRod(prizeText) {
    if (!prizeText) return true; // 若OCR未读出字，默认放行防误杀
    let whiteArr = storage.get("prizeWhiteWords", "钓竿,鱼竿,综合竿,台钓,手竿,竿").split(/[,，]/).map(s => s.trim()).filter(s => s);
    let blackArr = storage.get("prizeBlackWords", "竿包,支架,浮漂,鱼线,线组,鱼护,钓椅").split(/[,，]/).map(s => s.trim()).filter(s => s);

    // 先剔除黑名单词汇（避免把“竿包”里的“竿”当成鱼竿）
    let cleaned = prizeText;
    for (let i = 0; i < blackArr.length; i++) {
        cleaned = cleaned.split(blackArr[i]).join("");
    }

    for (let i = 0; i < whiteArr.length; i++) {
        if (cleaned.indexOf(whiteArr[i]) !== -1) {
            return true;
        }
    }
    return false;
}

// 处理可能出现的“同意并加入会员”或键盘“发送”按钮
function handlePossibleSecondaryPrompt(W, H) {
    let subRes = recognizeRegion(0, Math.floor(H * 0.45), W, Math.floor(H * 0.50));
    for (let i = 0; i < subRes.length; i++) {
        let t = subRes[i].text;
        if (t.indexOf("同意并加入") !== -1 || t.indexOf("加入会员") !== -1 || t === "发送") {
            let bx = subRes[i].bounds.centerX();
            let by = subRes[i].bounds.centerY() + Math.floor(H * 0.45);
            safeClick(bx, by, 8);
            break;
        }
    }
}

// 检查并关闭“未中奖 / 我知道了”弹窗或记录中奖
function checkAndClearResultPopup(W, H, curRoom) {
    let offsetY = Math.floor(H * 0.35);
    let res = recognizeRegion(0, offsetY, W, Math.floor(H * 0.50));
    if (!res || res.length === 0) return "NONE";

    let fullText = res.map(r => r.text).join(" ");

    // 1. 识别图7“未中奖，好运在路上”与“我知道了”按钮
    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("我知道了") !== -1 || txt.indexOf("知道了") !== -1) {
            let bx = res[i].bounds.centerX();
            let by = res[i].bounds.centerY() + offsetY;
            writeLog("点击关闭未中奖弹窗[我知道了]");
            safeClick(bx, by, 10);
            resetRoomBagState(curRoom);
            return "CLOSED_RESULT";
        }
    }

    // 2. 识别真实中奖弹窗
    let isWin = (fullText.indexOf("立即领取") !== -1 || fullText.indexOf("填写地址") !== -1 || fullText.indexOf("收货地址") !== -1) ||
                (fullText.indexOf("恭喜") !== -1 && fullText.indexOf("未中奖") === -1 && fullText.indexOf("中奖") !== -1);
    if (isWin) {
        let bagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
        if (curRoom.lastWinBagId !== bagId) {
            curRoom.lastWinBagId = bagId;
            storage.put("winCount", storage.get("winCount", 0) + 1);
            writeLog("🎉 恭喜中奖！已保存证据截图");
            try {
                let sc = captureScreen();
                if (sc) images.save(sc, "/sdcard/Pictures/fudai_win_" + Date.now() + ".png");
            } catch (e) {}
            device.vibrate(3500);
        }
        resetRoomBagState(curRoom);
        return "WIN";
    }
    return "NONE";
}

function checkIsStreamClosed() {
    let node = textContains("直播已结束").findOne(200) || textContains("已下播").findOne(200);
    return node != null;
}

// ==================== 8. 进房缓冲与双模式切房调度器（关注列表模式 + 上下滑轮播模式） ====================

function waitRoomReadyAndScan(room, activeRooms, W, H) {
    // 进房后等待福袋加载（若已知快开奖则缩短等待，发现福袋立即提前结束等待）
    let maxWaitSec = 13;
    let start = Date.now();
    while ((Date.now() - start) < maxWaitSec * 1000) {
        let sec = Math.round((Date.now() - start) / 1000);
        updateRightSideFloaty(room.name, activeRooms, "等福袋加载(" + sec + "s)");
        let bag = findTopLeftFudai(W, H);
        if (bag) {
            return bag;
        }
        sleep(1400);
    }
    return null;
}

function refreshCurrentRoom(curRoom, activeRooms, W, H) {
    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    swipe(sx, Math.floor(H * 0.76), ex, Math.floor(H * 0.22), random(320, 480));
    sleep(random(2500, 3800));
    swipe(ex, Math.floor(H * 0.24), sx, Math.floor(H * 0.78), random(320, 480));
    waitRoomReadyAndScan(curRoom, activeRooms, W, H);
}

// 切房总入口：根据 UI 选择执行“方式A：点右上角X从关注正在直播列表进”或“方式B：上下滑最多N个直播间”
function switchRoomDispatcher(targetRoom, activeRooms, W, H) {
    let method = storage.get("switchMethod", "list");
    if (method === "swipe") {
        if (switchBySwipeUpDown(targetRoom, activeRooms, W, H)) {
            return true;
        }
        // 若滑动 N 次未找到，自动用点右上角 X 关注列表兜底
        writeLog("滑动未找到目标房，使用关注列表兜底");
    }
    return switchByCloseToLiveList(targetRoom, activeRooms, W, H);
}

/**
 * 方式A（推荐）：点直播间右上角 X (94.3% W, 6.7% H) 退回图1/图10“正在直播”关注列表，识别名称进入
 */
function switchByCloseToLiveList(targetRoom, activeRooms, W, H) {
    if (!textContains("正在直播").findOne(300)) {
        safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
        sleep(random(1200, 2000));
    }

    if (!textContains("正在直播").findOne(600) && !textContains("直播中").findOne(600)) {
        back();
        sleep(random(1500, 2300));
    }

    let coreKey = targetRoom.matchKey.replace(/\*/g, "").trim();

    // 最多在“正在直播”列表页扫描 2 屏（第一屏含前4~6个直播间，若配置更多可上滑一下）
    for (let page = 0; page < 2; page++) {
        // 1. 优先用无障碍节点匹配名称
        let cardNode = textContains(coreKey).boundsInside(0, Math.floor(H * 0.16), W, Math.floor(H * 0.92)).findOne(500) ||
                       descContains(coreKey).boundsInside(0, Math.floor(H * 0.16), W, Math.floor(H * 0.92)).findOne(500);
        if (cardNode) {
            let b = cardNode.bounds();
            // 若匹配的是汉鼎官方，排除“户外”混入；同时优先点击位置靠上的主号卡片（避开图1第二排234人的同名矩阵小号）
            safeClick(b.centerX(), b.centerY() - 75, 12);
            sleep(random(1500, 2200));
            let sniff = sniffCurrentRoom(W, H, activeRooms);
            if (sniff.matchedIdx !== -1 && activeRooms[sniff.matchedIdx].name === targetRoom.name) {
                targetRoom.failEnterCount = 0;
                return true;
            }
        }

        // 2. 局部 OCR 扫描“正在直播”列表区 (Y: 16% ~ 88%)
        let listTop = Math.floor(H * 0.16);
        let res = recognizeRegion(0, listTop, W, Math.floor(H * 0.72));
        for (let i = 0; i < res.length; i++) {
            if (isWildcardMatch(res[i].text, targetRoom.matchKey)) {
                let tx = res[i].bounds.centerX();
                let ty = res[i].bounds.centerY() + listTop - 65;
                safeClick(tx, ty, 12);
                sleep(random(1500, 2200));
                targetRoom.failEnterCount = 0;
                return true;
            }
        }

        // 若第1屏没找到且勾选了较多直播间，向上滑动半屏看下面的直播间
        if (page === 0 && activeRooms.length > 4) {
            swipe(Math.floor(W * 0.5), Math.floor(H * 0.75), Math.floor(W * 0.5), Math.floor(H * 0.30), random(350, 500));
            sleep(random(1200, 1800));
        }
    }

    // 兜底：若目标为前两个槽位，按图1第一排左一(26% W, 33% H) / 右一(74% W, 33% H) 点击
    if (targetRoom.slotIdx === 0) {
        safeClick(Math.floor(W * 0.26), Math.floor(H * 0.33), 12);
        return true;
    } else if (targetRoom.slotIdx === 1) {
        safeClick(Math.floor(W * 0.74), Math.floor(H * 0.33), 12);
        return true;
    }

    targetRoom.failEnterCount += 1;
    return false;
}

/**
 * 方式B：在直播间内上下滑动切换，最多往下翻 maxSwipeCount 个直播间（默认5个）
 */
function switchBySwipeUpDown(targetRoom, activeRooms, W, H) {
    let maxSwipes = storage.get("maxSwipeCount", 5);
    for (let step = 1; step <= maxSwipes; step++) {
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        // 向上滑动切换到下一个直播间
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(320, 480));
        sleep(random(2200, 3200));

        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.matchedIdx !== -1 && activeRooms[sniff.matchedIdx].name === targetRoom.name) {
            writeLog("滑动第 " + step + " 次找到目标房: " + targetRoom.name);
            targetRoom.failEnterCount = 0;
            return true;
        }
    }
    return false;
}