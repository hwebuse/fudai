"ui";

/**
 * 汉鼎双直播间福袋助手 v4.0 (实机全截图校准 + GPT交叉核验 + AutoJs6 v6.8.0 定稿版)
 * 
 * 使用方法：
 * 1. 先手动打开抖音，进入“正在直播”列表页或“汉鼎官方旗舰店”直播间
 * 2. 在本界面点击“保存并启动脚本”，切换到抖音即可自动运行
 */

let storage = storages.create("handing_fudai_v4");

// ==================== 1. UI 可视化配置界面 ====================
ui.layout(
    <ScrollView bg="#F5F5F5">
        <vertical padding="16">
            <text text="汉鼎双直播间福袋助手 v4.0" textSize="20sp" textColor="#222222" textStyle="bold" marginBottom="8"/>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="12">
                <vertical>
                    <text text="一、直播间与时间阈值设置" textStyle="bold" textColor="#333333" marginBottom="4"/>
                    <horizontal gravity="center_vertical">
                        <text text="主直播间：" textSize="13sp" w="90dp"/>
                        <input id="mainRoom" text="{{storage.get('mainRoom', '汉鼎官方旗舰店')}}" w="*" textSize="13sp"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="副直播间：" textSize="13sp" w="90dp"/>
                        <input id="subRoom" text="{{storage.get('subRoom', '汉鼎户外旗舰店')}}" w="*" textSize="13sp"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="进房最长等：" textSize="13sp" w="90dp"/>
                        <input id="maxReadySec" inputType="number" text="{{storage.get('maxReadySec', '14')}}" w="50dp" textSize="13sp"/>
                        <text text="秒 (出福袋即提前结束等待)" textSize="12sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="长福袋阈值：" textSize="13sp" w="90dp"/>
                        <input id="skipLongSec" inputType="number" text="{{storage.get('skipLongSec', '360')}}" w="50dp" textSize="13sp"/>
                        <text text="秒 (超此时间先看另一间)" textSize="12sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="无福袋退场：" textSize="13sp" w="90dp"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin', '15')}}" w="50dp" textSize="13sp"/>
                        <text text="分钟无福袋回桌面息屏" textSize="12sp" textColor="#666666"/>
                    </horizontal>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="12">
                <vertical>
                    <text text="二、功能开关与刷新策略" textStyle="bold" textColor="#333333" marginBottom="4"/>
                    <Switch id="switchRoomToggle" text="开启主/副直播间切换 (报名后自动锁房防掉资格)" checked="{{storage.get('switchRoom', true)}}" textSize="13sp" margin="0 2"/>
                    <Switch id="randomLikeToggle" text="等待期间偶尔在主播区双击点赞 (防检测)" checked="{{storage.get('randomLike', true)}}" textSize="13sp" margin="0 2"/>
                    <Switch id="autoHomeToggle" text="下播或长期无福袋自动退回桌面息屏" checked="{{storage.get('autoHome', true)}}" textSize="13sp" margin="0 2"/>
                    
                    <text text="当开奖后左上角福袋卡住不显示时：" textSize="12sp" textColor="#555555" marginTop="6"/>
                    <radiogroup id="refreshModeGroup" orientation="vertical">
                        <radio id="modeCloseReenter" text="点右上角X退回列表重进/切房 (推荐，最稳)" checked="{{storage.get('refreshMode', 'close') === 'close'}}" textSize="12sp"/>
                        <radio id="modeSwipeUpDown" text="上下滑动切换直播间再滑回来" checked="{{storage.get('refreshMode', 'close') === 'swipe'}}" textSize="12sp"/>
                    </radiogroup>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="12">
                <vertical>
                    <text text="三、精准去重统计看板" textStyle="bold" textColor="#333333" marginBottom="4"/>
                    <text id="statText" text="累计成功参与：0 次 | 累计中奖：0 次" textSize="14sp" textColor="#0066CC"/>
                    <text id="logText" text="最近日志：等待启动..." textSize="11sp" textColor="#666666" marginTop="4"/>
                    <horizontal marginTop="4">
                        <button id="resetStatBtn" text="清零统计与缓存" style="Widget.AppCompat.Button.Borderless" w="auto" h="36dp" textSize="12sp"/>
                    </horizontal>
                </vertical>
            </card>

            <horizontal marginTop="8">
                <button id="startBtn" text="保存并启动脚本" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="48dp" textSize="15sp"/>
                <button id="stopBtn" text="停止运行" w="110dp" h="48dp" textSize="14sp" marginLeft="8"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局状态、日志与资源回收 ====================
let workThread = null;
let floatWindow = null;
let ocrEngine = null;

function writeLog(msg) {
    let timeStr = new Date().toTimeString().slice(0, 8);
    let line = "[" + timeStr + "] " + msg;
    console.log(line);
    ui.run(() => {
        if (ui.logText) ui.logText.setText("最近日志：" + line);
    });
}

function refreshStatUI() {
    let j = storage.get("joinCount", 0);
    let w = storage.get("winCount", 0);
    ui.run(() => {
        if (ui.statText) ui.statText.setText("累计成功参与：" + j + " 次 | 累计中奖：" + w + " 次");
    });
}
refreshStatUI();

function cleanupResources() {
    try {
        if (workThread && workThread.isAlive()) {
            workThread.interrupt();
        }
    } catch (e) {}
    workThread = null;

    try {
        if (floatWindow) {
            floatWindow.close();
            floatWindow = null;
        }
    } catch (e) {}

    try {
        if (ocrEngine && typeof ocrEngine.release === "function") {
            ocrEngine.release();
        }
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
    storage.remove("roomsStateJson");
    refreshStatUI();
    writeLog("统计数据与房间缓存已清零");
});

ui.stopBtn.on("click", () => {
    cleanupResources();
    writeLog("脚本已手动停止");
    toast("脚本已停止");
});

ui.startBtn.on("click", () => {
    storage.put("mainRoom", ui.mainRoom.text().trim());
    storage.put("subRoom", ui.subRoom.text().trim());
    storage.put("maxReadySec", parseInt(ui.maxReadySec.text().trim()) || 14);
    storage.put("skipLongSec", parseInt(ui.skipLongSec.text().trim()) || 360);
    storage.put("maxIdleMin", parseInt(ui.maxIdleMin.text().trim()) || 15);
    storage.put("switchRoom", ui.switchRoomToggle.isChecked());
    storage.put("randomLike", ui.randomLikeToggle.isChecked());
    storage.put("autoHome", ui.autoHomeToggle.isChecked());
    storage.put("refreshMode", ui.modeSwipeUpDown.isChecked() ? "swipe" : "close");

    if (workThread && workThread.isAlive()) {
        toast("脚本已在运行中，无需重复启动");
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
            initFloaty();
            writeLog("脚本已启动，请切换到抖音直播间画面");
            toast("启动成功！请切换到抖音");
            sleep(2000);
            runStateMachineEngine();
        } catch (err) {
            writeLog("运行异常终止: " + err);
        } finally {
            cleanupResources();
        }
    });
});

// ==================== 3. 兼容 AutoJs6 v6.8.0 的 OCR 初始化与局部识别 ====================

function initOcrEngine() {
    try {
        if (typeof ocr !== "undefined" && ocr.mlkit) {
            ocr.mode = "mlkit";
            ocrEngine = ocr.mlkit;
            writeLog("已加载 AutoJs6 MLKit OCR 引擎");
            return;
        }
        if (typeof $ocr !== "undefined" && typeof $ocr.create === "function") {
            ocrEngine = $ocr.create({ models: "default" });
            writeLog("已通过 $ocr.create 加载 OCR 引擎");
            return;
        }
        if (typeof ocr !== "undefined" && typeof ocr.detect === "function") {
            ocrEngine = ocr;
            writeLog("已加载全局 ocr 引擎");
            return;
        }
    } catch (e) {
        writeLog("OCR 初始化警告: " + e);
    }
}

/**
 * 异常安全的局部区域 OCR 识别函数
 * 统一将返回项规范化为 { text: string, bounds: Rect }，兼容 AutoJs6 v6.8.0 的 .label 与 .text 属性
 */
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

        let rawList = [];
        if (ocrEngine && typeof ocrEngine.detect === "function") {
            rawList = ocrEngine.detect(clip) || [];
        } else if (typeof ocr !== "undefined" && typeof ocr.detect === "function") {
            rawList = ocr.detect(clip) || [];
        }

        let normalized = [];
        for (let i = 0; i < rawList.length; i++) {
            let item = rawList[i];
            if (!item) continue;
            let txt = item.label || item.text || "";
            if (txt && item.bounds) {
                normalized.push({ text: String(txt).trim(), bounds: item.bounds });
            }
        }
        return normalized;
    } catch (e) {
        writeLog("局部OCR异常: " + e);
        return [];
    } finally {
        if (clip) {
            try { clip.recycle(); } catch (e) {}
        }
    }
}

// ==================== 4. 悬浮窗实时看板 ====================
function initFloaty() {
    floatWindow = floaty.rawWindow(
        <frame bg="#AA000000" padding="6" cornerRadius="6dp">
            <vertical>
                <text id="fwRoom" text="当前：等待进入抖音" textColor="#FFFFFF" textSize="11sp"/>
                <text id="fwTime" text="主:--s | 副:--s" textColor="#FFD700" textSize="11sp"/>
                <text id="fwStat" text="已抢:0次 | 状态:待机" textColor="#00FF7F" textSize="11sp"/>
            </vertical>
        </frame>
    );
    floatWindow.setPosition(Math.floor(device.width * 0.42), Math.floor(device.height * 0.035));
    floatWindow.setTouchable(false);
}

function updateFloaty(curName, rooms, statusMsg) {
    if (!floatWindow) return;
    let now = Date.now();
    let r0 = rooms[0].currentBagEndAt > now ? Math.round((rooms[0].currentBagEndAt - now) / 1000) + "s" : "--";
    let r1 = rooms[1].currentBagEndAt > now ? Math.round((rooms[1].currentBagEndAt - now) / 1000) + "s" : "--";
    let joinCount = storage.get("joinCount", 0);
    ui.run(() => {
        if (!floatWindow) return;
        floatWindow.fwRoom.setText("当前：" + curName);
        floatWindow.fwTime.setText("主:" + r0 + " | 副:" + r1);
        floatWindow.fwStat.setText("已抢:" + joinCount + "次 | " + statusMsg);
    });
}

// ==================== 5. 防风控分级偏移点击与拟人双击点赞 ====================

function safeClick(x, y, maxOffset) {
    let limit = maxOffset || 8;
    let minOff = Math.min(3, limit);
    let offsetX = (random(0, 1) === 0 ? 1 : -1) * random(minOff, limit);
    let offsetY = (random(0, 1) === 0 ? 1 : -1) * random(minOff, limit);
    let tx = Math.max(10, Math.min(device.width - 10, Math.floor(x + offsetX)));
    let ty = Math.max(10, Math.min(device.height - 10, Math.floor(y + offsetY)));

    press(tx, ty, random(45, 95));
    sleep(random(1500, 3200));
}

// 拟人双击点赞（锁定在中间主播人物无遮挡区 32%~62% W, 38%~58% H）
function humanDoubleTapLike() {
    if (!storage.get("randomLike", true)) return;
    if (random(1, 100) > 22) return;

    let W = device.width;
    let H = device.height;
    let baseX = random(Math.floor(W * 0.32), Math.floor(W * 0.62));
    let baseY = random(Math.floor(H * 0.38), Math.floor(H * 0.58));

    let tapCount = random(2, 5);
    for (let i = 0; i < tapCount; i++) {
        press(baseX + random(-10, 10), baseY + random(-10, 10), random(35, 75));
        sleep(random(95, 175));
    }
    sleep(random(1200, 2600));
}

// ==================== 6. 双房间状态持久化与唯一福袋 ID ====================

function createDefaultRooms() {
    return [
        {
            name: storage.get("mainRoom", "汉鼎官方旗舰店"),
            keyWord: "官方",
            isMain: true,
            currentBagEndAt: 0,
            lastObservedAt: 0,
            lastEnterAt: 0,
            joinedBagId: "",
            lastWinBagId: "",
            noBagPolls: 0,
            failEnterCount: 0,
            isLive: true
        },
        {
            name: storage.get("subRoom", "汉鼎户外旗舰店"),
            keyWord: "户外",
            isMain: false,
            currentBagEndAt: 0,
            lastObservedAt: 0,
            lastEnterAt: 0,
            joinedBagId: "",
            lastWinBagId: "",
            noBagPolls: 0,
            failEnterCount: 0,
            isLive: true
        }
    ];
}

function loadRoomsState() {
    let def = createDefaultRooms();
    let savedJson = storage.get("roomsStateJson", "");
    if (!savedJson) return def;
    try {
        let parsed = JSON.parse(savedJson);
        if (Array.isArray(parsed) && parsed.length === 2) {
            parsed[0].name = def[0].name;
            parsed[1].name = def[1].name;
            parsed[0].isLive = true;
            parsed[1].isLive = true;
            return parsed;
        }
    } catch (e) {}
    return def;
}

function saveRoomsState(rooms) {
    try {
        storage.put("roomsStateJson", JSON.stringify(rooms));
    } catch (e) {}
}

function computeBagId(roomName, endTimestampMs) {
    if (!endTimestampMs || endTimestampMs <= 0) return roomName + "_unknown";
    let bucket = Math.round(endTimestampMs / 30000);
    return roomName + "_bag_" + bucket;
}

// ==================== 7. 核心状态机（含超级福袋锁房防掉资格机制） ====================

function runStateMachineEngine() {
    let W = device.width;
    let H = device.height;
    let rooms = loadRoomsState();
    let curIdx = 0;

    const MIN_STAY_MS = 25000;
    const SWITCH_COOLDOWN_MS = 30000;
    let lastSwitchAt = 0;
    let lastFoundBagGlobalAt = Date.now();

    rooms[curIdx].lastEnterAt = Date.now();
    waitRoomReadyAndScan(rooms[curIdx], rooms, W, H);

    while (true) {
        let curRoom = rooms[curIdx];
        let otherIdx = 1 - curIdx;
        let otherRoom = rooms[otherIdx];
        let switchEnabled = storage.get("switchRoom", true);
        let maxIdleMs = storage.get("maxIdleMin", 15) * 60 * 1000;
        let skipLongSec = storage.get("skipLongSec", 360);

        // 0. 全局超时退场检查
        if (Date.now() - lastFoundBagGlobalAt > maxIdleMs) {
            writeLog("连续 " + storage.get("maxIdleMin", 15) + " 分钟无福袋，自动退回桌面");
            updateFloaty(curRoom.name, rooms, "超时退回桌面");
            if (storage.get("autoHome", true)) {
                home();
                device.cancelKeepingAwake();
            }
            break;
        }

        // 1. 检查底部是否有滞留弹窗或“未中奖/我知道了”结果框
        let popupStatus = handleBottomPopupAndVerify(W, H, curRoom, false);
        if (popupStatus === "CLOSED_RESULT" || popupStatus === "WIN") {
            saveRoomsState(rooms);
            // 开奖结束后等待 5~8 秒缓冲
            sleep(random(5000, 8000));
        }

        // 2. 检测当前直播间是否下播
        if (checkIsStreamClosed()) {
            writeLog(curRoom.name + " 已下播");
            curRoom.isLive = false;
            curRoom.currentBagEndAt = 0;
            curRoom.joinedBagId = "";
            saveRoomsState(rooms);

            if (switchEnabled && otherRoom.isLive && otherRoom.failEnterCount < 3) {
                updateFloaty(curRoom.name, rooms, "下播切另一间");
                if (switchToTargetRoomVerified(otherRoom, W, H)) {
                    curIdx = otherIdx;
                    lastSwitchAt = Date.now();
                    rooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyAndScan(rooms[curIdx], rooms, W, H);
                    continue;
                }
            } else if (storage.get("autoHome", true)) {
                home();
                device.cancelKeepingAwake();
                break;
            }
        }

        // 3. 扫描左上角福袋（横向已扩展至 0%~45%，支持第1、2、3图标位置）
        updateFloaty(curRoom.name, rooms, "扫描左上福袋");
        let bagInfo = findTopLeftFudai(W, H);

        if (bagInfo) {
            lastFoundBagGlobalAt = Date.now();
            curRoom.noBagPolls = 0;

            if (bagInfo.remainSec > 0) {
                curRoom.currentBagEndAt = Date.now() + bagInfo.remainSec * 1000;
                curRoom.lastObservedAt = Date.now();
            }

            let currentBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
            let isAlreadyJoinedThisBag = (curRoom.joinedBagId === currentBagId) && (Date.now() < curRoom.currentBagEndAt);

            if (!isAlreadyJoinedThisBag) {
                // 智能判断：如果当前还没报名，且剩余时间超过长福袋阈值（如 >360秒），而另一房间冷却完毕可去查看，则先不报名切去另一间看看
                let canCheckOtherFirst = switchEnabled && otherRoom.isLive && otherRoom.failEnterCount < 3 &&
                                         (Date.now() - curRoom.lastEnterAt >= MIN_STAY_MS) &&
                                         (Date.now() - lastSwitchAt >= SWITCH_COOLDOWN_MS) &&
                                         (bagInfo.remainSec > skipLongSec);

                if (canCheckOtherFirst) {
                    writeLog("当前福袋剩余 " + bagInfo.remainSec + "s 较长，先切去 " + otherRoom.name + " 查看");
                    updateFloaty(curRoom.name, rooms, "福袋太长切房看");
                    if (switchToTargetRoomVerified(otherRoom, W, H)) {
                        curIdx = otherIdx;
                        lastSwitchAt = Date.now();
                        rooms[curIdx].lastEnterAt = Date.now();
                        waitRoomReadyAndScan(rooms[curIdx], rooms, W, H);
                        continue;
                    }
                }

                // 点开左上角福袋进行报名
                updateFloaty(curRoom.name, rooms, "点福袋报名");
                safeClick(bagInfo.x, bagInfo.y, 5);
                handleBottomPopupAndVerify(W, H, curRoom, true);
                refreshStatUI();
            }
            saveRoomsState(rooms);
        } else {
            curRoom.noBagPolls += 1;
            if (Date.now() > curRoom.currentBagEndAt) {
                curRoom.currentBagEndAt = 0;
                curRoom.joinedBagId = "";
            }
            updateFloaty(curRoom.name, rooms, "无福袋(" + curRoom.noBagPolls + "/3)");
        }

        // 4. 状态机切房与刷新评估（严格遵守“超级福袋报名后锁房不离开”规则）
        let now = Date.now();
        let stayDuration = now - curRoom.lastEnterAt;
        let sinceLastSwitch = now - lastSwitchAt;
        let curRemainSec = (curRoom.currentBagEndAt - now) / 1000;
        let curBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
        let curJoined = (curRoom.joinedBagId === curBagId) && (curRemainSec > 0);

        // 【核心保护】只要当前房间已经报名且尚未开奖，锁死在当前房间等待开奖，绝不离开直播间！
        if (curJoined) {
            humanDoubleTapLike();
            let pollMs = (curRemainSec < 22) ? random(3000, 5000) : random(8000, 12000);
            updateFloaty(curRoom.name, rooms, "已报名锁房(" + Math.round(curRemainSec) + "s)");
            sleep(pollMs);
            continue;
        }

        // 当未处于锁房状态，且连续 3 次未检测到福袋时：触发切房或同房刷新
        if (curRoom.noBagPolls >= 3) {
            curRoom.noBagPolls = 0;
            if (switchEnabled && otherRoom.isLive && otherRoom.failEnterCount < 3 &&
                stayDuration >= MIN_STAY_MS && sinceLastSwitch >= SWITCH_COOLDOWN_MS) {
                writeLog(curRoom.name + " 连续无福袋，切往 " + otherRoom.name);
                updateFloaty(curRoom.name, rooms, "无福袋切另一间");
                if (switchToTargetRoomVerified(otherRoom, W, H)) {
                    curIdx = otherIdx;
                    lastSwitchAt = Date.now();
                    rooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyAndScan(rooms[curIdx], rooms, W, H);
                    continue;
                }
            } else {
                let refreshMode = storage.get("refreshMode", "close");
                writeLog(curRoom.name + " 执行同房刷新 (" + refreshMode + ")");
                if (refreshMode === "swipe") {
                    refreshBySwipeUpDown(W, H, curRoom, rooms);
                } else {
                    switchToTargetRoomVerified(curRoom, W, H);
                    waitRoomReadyAndScan(curRoom, rooms, W, H);
                }
                continue;
            }
        }

        // 5. 等待间隙随机在主播区双击点赞
        humanDoubleTapLike();

        // 6. 8~12 秒随机轮询
        let pollMs = random(8000, 12000);
        updateFloaty(curRoom.name, rooms, Math.round(pollMs / 1000) + "s后轮询");
        sleep(pollMs);
    }
}

// ==================== 8. 动态进房就绪检测与同房上下滑刷新 ====================

function waitRoomReadyAndScan(room, rooms, W, H) {
    let maxWaitSec = storage.get("maxReadySec", 14);
    let startWait = Date.now();
    while ((Date.now() - startWait) < maxWaitSec * 1000) {
        let elapsed = Math.round((Date.now() - startWait) / 1000);
        updateFloaty(room.name, rooms, "就绪检测(" + elapsed + "/" + maxWaitSec + "s)");

        let bag = findTopLeftFudai(W, H);
        if (bag) {
            writeLog(room.name + " 进房 " + elapsed + "s 检测到福袋，提前就绪");
            return bag;
        }
        sleep(1300);
    }
    return null;
}

function refreshBySwipeUpDown(W, H, curRoom, rooms) {
    updateFloaty(curRoom.name, rooms, "上下滑刷新中");
    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    swipe(sx, Math.floor(H * 0.75), ex, Math.floor(H * 0.23), random(330, 480));
    sleep(random(2600, 3800));
    swipe(ex, Math.floor(H * 0.24), sx, Math.floor(H * 0.77), random(330, 480));
    waitRoomReadyAndScan(curRoom, rooms, W, H);
}

// ==================== 9. 实机截图精准校准的视觉识别函数 ====================

/**
 * 识别左上角福袋及倒计时
 * 已按实机截图扩展横向范围至 X: 0~45%, Y: 11%~20%，覆盖第1、第2、第3个图标位置，并过滤 00:00
 */
function findTopLeftFudai(W, H) {
    let timeReg = /(\d{2})\s*[:：]\s*(\d{2})/;
    let roiL = 0;
    let roiT = Math.floor(H * 0.11);
    let roiW = Math.floor(W * 0.45);
    let roiH = Math.floor(H * 0.09);

    // 1. 优先尝试无障碍节点查找
    let node = descMatches(timeReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(250) ||
               textMatches(timeReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(250);
    if (node) {
        let b = node.bounds();
        let txt = node.desc() || node.text() || "";
        let m = txt.match(timeReg);
        let sec = m ? (parseInt(m[1]) * 60 + parseInt(m[2])) : 0;
        if (sec > 3) {
            return { x: b.centerX(), y: b.centerY() - 22, remainSec: sec };
        }
    }

    // 2. 局部 OCR 识别左上角 0~45% 区域
    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    for (let i = 0; i < res.length; i++) {
        let item = res[i];
        let m = item.text.match(timeReg);
        if (m) {
            let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
            // 过滤开奖结束停留在 00:00 的旧福袋图标
            if (sec > 3) {
                return {
                    x: item.bounds.centerX(),
                    y: item.bounds.centerY() + roiT - 22,
                    remainSec: sec
                };
            }
        }
    }
    return null;
}

/**
 * 处理底部超级福袋弹窗与开奖结果弹窗
 * 严格按实机截图校准：
 * 1. 支持带空格冒号倒计时 "03 : 02 后开奖"
 * 2. 剔除右上角 "360人 已参与" 干扰，仅以 "任务已完成" 或 "请勿离开直播间" 作为已报名标志
 * 3. 点击 "一键发表评论" 后适配弹窗自动收起
 * 4. 识别未中奖弹窗 "我知道了" 并点击关闭
 */
function handleBottomPopupAndVerify(W, H, curRoom, allowClickJoin) {
    // 扫描屏幕中下部区域 (Y: 35% ~ 96%)，同时覆盖中间的“未中奖/我知道了”卡片与底部“超级福袋”半屏弹窗
    let offsetY = Math.floor(H * 0.35);
    let res = recognizeRegion(0, offsetY, W, Math.floor(H * 0.61));
    if (!res || res.length === 0) return "NONE";

    let timeReg = /(\d{2})\s*[:：]\s*(\d{2})/;
    let fullText = "";
    for (let i = 0; i < res.length; i++) {
        fullText += res[i].text + " ";
        let m = res[i].text.match(timeReg);
        if (m) {
            let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
            if (sec > 0) {
                curRoom.currentBagEndAt = Date.now() + sec * 1000;
                curRoom.lastObservedAt = Date.now();
            }
        }
    }

    let curBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);

    // 1. 先检查是否为未中奖弹窗（包含“未中奖”、“好运在路上”或按钮“我知道了”）
    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("我知道了") !== -1 || txt.indexOf("知道了") !== -1) {
            let btnX = res[i].bounds.centerX();
            let btnY = res[i].bounds.centerY() + offsetY;
            writeLog("识别到未中奖弹窗[我知道了]，点击关闭");
            safeClick(btnX, btnY, 10);
            curRoom.currentBagEndAt = 0;
            curRoom.joinedBagId = "";
            return "CLOSED_RESULT";
        }
    }

    // 2. 检查是否为真实中奖弹窗（排除“本轮 xxx 等1人抽中”的未中奖文案，必须含“立即领取”或“收货地址”或“恭喜中奖”）
    let isWinPopup = (fullText.indexOf("立即领取") !== -1 || fullText.indexOf("填写地址") !== -1 || fullText.indexOf("收货地址") !== -1) ||
                     (fullText.indexOf("恭喜") !== -1 && fullText.indexOf("未中奖") === -1 && fullText.indexOf("中奖") !== -1);
    if (isWinPopup) {
        if (curRoom.lastWinBagId !== curBagId) {
            curRoom.lastWinBagId = curBagId;
            storage.put("winCount", storage.get("winCount", 0) + 1);
            writeLog("🎉 确认中奖！已截图保存: " + curBagId);
            try {
                let winScreen = captureScreen();
                if (winScreen) images.save(winScreen, "/sdcard/Pictures/fudai_win_" + Date.now() + ".png");
            } catch (e) {}
            device.vibrate(3000);
        }
        curRoom.currentBagEndAt = 0;
        curRoom.joinedBagId = "";
        return "WIN";
    }

    // 3. 检查是否已经是“任务已完成 等待开奖 / 请勿离开直播间”状态（绝不用“已参与”判断，防止右上角“360人已参与”误判）
    if (fullText.indexOf("任务已完成") !== -1 || fullText.indexOf("请勿离开直播间") !== -1 || fullText.indexOf("失去抽奖资格") !== -1) {
        if (curRoom.joinedBagId !== curBagId) {
            curRoom.joinedBagId = curBagId;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("确认超级福袋已完成任务 [" + curBagId + "]，统计+1");
        }
        // 弹窗仍开着，点击上方主播区空白处 (50% W, 25% H) 收起弹窗
        safeClick(W * 0.5, H * 0.25, 12);
        return "ALREADY_JOINED";
    }

    // 4. 尋找底部“一键发表评论”按钮并点击
    if (allowClickJoin) {
        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text;
            let btnX = res[i].bounds.centerX();
            let btnY = res[i].bounds.centerY() + offsetY;

            if (txt.indexOf("一键发表评论") !== -1 || txt.indexOf("发表评论") !== -1 || txt.indexOf("一键发评论") !== -1) {
                writeLog("点击底部按钮: " + txt);
                safeClick(btnX, btnY, 12);

                // 点击“一键发表评论”后抖音会自动发送评论并自动收起底部弹窗（见实机截图3）
                sleep(800);
                let checkAfter = recognizeRegion(0, Math.floor(H * 0.50), W, Math.floor(H * 0.46));
                let afterText = checkAfter.map(r => r.text).join(" ");

                // 若弹窗已自动关闭（找不到“超级福袋”和“一键发表评论”），或显示“任务已完成/请勿离开直播间”，均确认为报名成功！
                if (afterText.indexOf("一键发表评论") === -1 || afterText.indexOf("任务已完成") !== -1 || afterText.indexOf("请勿离开直播间") !== -1) {
                    if (curRoom.joinedBagId !== curBagId) {
                        curRoom.joinedBagId = curBagId;
                        storage.put("joinCount", storage.get("joinCount", 0) + 1);
                        writeLog("报名成功并锁房等待开奖 [" + curBagId + "]，统计+1");
                    }
                    // 只有当弹窗依然停留在屏幕上时，才点击上方空白处收起
                    if (afterText.indexOf("任务已完成") !== -1 || afterText.indexOf("请勿离开直播间") !== -1) {
                        safeClick(W * 0.5, H * 0.25, 12);
                    }
                    return "VERIFIED_JOINED";
                } else {
                    writeLog("警告：点击后未完成报名，稍后重试");
                    return "JOIN_FAILED";
                }
            }
        }
    }

    return "NONE";
}

function checkIsStreamClosed() {
    let node = textContains("直播已结束").findOne(200) || textContains("已下播").findOne(200);
    return node != null;
}

function verifyInsideTargetRoom(targetRoom, W, H) {
    if (textContains("正在直播").findOne(300)) {
        return false;
    }
    let titleNode = textContains(targetRoom.keyWord).boundsInside(0, 0, Math.floor(W * 0.65), Math.floor(H * 0.12)).findOne(400) ||
                    descContains(targetRoom.keyWord).boundsInside(0, 0, Math.floor(W * 0.65), Math.floor(H * 0.12)).findOne(400);
    if (titleNode) return true;

    let topRes = recognizeRegion(Math.floor(W * 0.08), Math.floor(H * 0.04), Math.floor(W * 0.52), Math.floor(H * 0.07));
    for (let i = 0; i < topRes.length; i++) {
        if (topRes[i].text.indexOf(targetRoom.keyWord) !== -1 || topRes[i].text.indexOf("汉鼎") !== -1) {
            return true;
        }
    }
    return false;
}

function switchToTargetRoomVerified(targetRoom, W, H) {
    // 若当前不在“正在直播”列表页，先点右上角 X 按钮 (94.3% W, 6.7% H) 退回列表页
    if (!textContains("正在直播").findOne(300)) {
        safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
        sleep(random(1200, 2000));
    }

    if (!textContains("正在直播").findOne(600) && !textContains("直播中").findOne(600)) {
        back();
        sleep(random(1500, 2300));
    }

    // 在“正在直播”第一排（高度 18% ~ 49% 区域）寻找目标卡片并点击
    let row1Top = Math.floor(H * 0.18);
    let row1Bottom = Math.floor(H * 0.49);
    let clicked = false;

    let cardNode = textContains(targetRoom.keyWord).boundsInside(0, row1Top, W, row1Bottom).findOne(600) ||
                   descContains(targetRoom.keyWord).boundsInside(0, row1Top, W, row1Bottom).findOne(600);
    if (cardNode) {
        let b = cardNode.bounds();
        safeClick(b.centerX(), b.centerY() - 80, 12);
        clicked = true;
    }

    if (!clicked) {
        let res = recognizeRegion(0, row1Top, W, row1Bottom - row1Top);
        for (let i = 0; i < res.length; i++) {
            if (res[i].text.indexOf(targetRoom.keyWord) !== -1) {
                safeClick(res[i].bounds.centerX(), res[i].bounds.centerY() + row1Top - 60, 12);
                clicked = true;
                break;
            }
        }
    }

    if (!clicked) {
        let fallbackX = targetRoom.isMain ? Math.floor(W * 0.26) : Math.floor(W * 0.74);
        safeClick(fallbackX, Math.floor(H * 0.33), 12);
    }

    sleep(random(1500, 2200));
    if (verifyInsideTargetRoom(targetRoom, W, H)) {
        targetRoom.failEnterCount = 0;
        writeLog("已确认进入直播间: " + targetRoom.name);
        return true;
    } else {
        targetRoom.failEnterCount += 1;
        writeLog("切房核验未通过 (" + targetRoom.name + ")，计数: " + targetRoom.failEnterCount);
        return false;
    }
}