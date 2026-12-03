"ui";

/**
 * 抖音鱼竿福袋助手 v6.1 (紧凑悬浮窗 + 严格品牌匹配 + 自动滑动找房定稿版)
 */

let storage = storages.create("fishing_rod_fudai_v6");

// 预设直播间（强制将 matchKey 绑定到具体品牌，杜绝“官方”二字通杀误入美人鱼）
const DEFAULT_FIXED_ROOMS = [
    { enabled: true,  name: "汉鼎官方旗舰店", matchKey: "汉鼎*官方*" },
    { enabled: true,  name: "汉鼎户外旗舰店", matchKey: "汉鼎*户外*" },
    { enabled: false, name: "沃鼎官方旗舰店", matchKey: "沃鼎*官方*" },
    { enabled: false, name: "光威鑫东专卖店", matchKey: "光威*专卖*" },
    { enabled: false, name: "富源百川官方店", matchKey: "富源*百川*" },
    { enabled: false, name: "美人鱼官方店",   matchKey: "美人鱼*官方*" }
];

function getFixedRoomCfg(idx) {
    let saved = storage.get("fixed_room_" + idx, null);
    return saved ? saved : DEFAULT_FIXED_ROOMS[idx];
}

// ==================== 1. UI 可视化配置界面 ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="12">
            <text text="抖音鱼竿福袋助手 v6.1" textSize="19sp" textColor="#1A1A1A" textStyle="bold" marginBottom="4"/>

            <card w="*" h="auto" margin="0 3" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="8">
                <vertical>
                    <text text="一、选择巡查模式" textStyle="bold" textColor="#333333" textSize="12sp" marginBottom="2"/>
                    <radiogroup id="patrolModeGroup" orientation="vertical">
                        <radio id="modeDynamic" text="模式A：全自动搜寻模式 (自动找抽鱼竿的主播凑满N个)" checked="{{storage.get('patrolMode', 'fixed') === 'dynamic'}}" textSize="11sp"/>
                        <radio id="modeFixed" text="模式B：指定名单模式 (严格按下方勾选的直播间)" checked="{{storage.get('patrolMode', 'fixed') === 'fixed'}}" textSize="11sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical" bg="#EEF6FF" padding="4 2" marginTop="2">
                        <text text="【模式A】自动搜寻鱼竿直播间上限：" textSize="11sp" textColor="#0055AA"/>
                        <input id="dynamicMaxN" inputType="number" text="{{storage.get('dynamicMaxN', '6')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="个" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>

                    <text text="【模式B】指定直播间列表 (必须带品牌名，防止误进其他官方店)：" textSize="10sp" textColor="#888888" marginTop="4"/>
                    <horizontal bg="#EEEEEE" padding="2 1">
                        <text text="启用" w="36dp" textSize="10sp" textColor="#666666"/>
                        <text text="显示名称" w="0dp" layout_weight="1.2" textSize="10sp" textColor="#666666"/>
                        <text text="匹配特征词" w="0dp" layout_weight="1" textSize="10sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <checkbox id="chk0" checked="{{getFixedRoomCfg(0).enabled}}" w="36dp"/>
                        <input id="name0" text="{{getFixedRoomCfg(0).name}}" w="0dp" layout_weight="1.2" textSize="11sp" singleLine="true"/>
                        <input id="key0" text="{{getFixedRoomCfg(0).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk1" checked="{{getFixedRoomCfg(1).enabled}}" w="36dp"/>
                        <input id="name1" text="{{getFixedRoomCfg(1).name}}" w="0dp" layout_weight="1.2" textSize="11sp" singleLine="true"/>
                        <input id="key1" text="{{getFixedRoomCfg(1).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk2" checked="{{getFixedRoomCfg(2).enabled}}" w="36dp"/>
                        <input id="name2" text="{{getFixedRoomCfg(2).name}}" w="0dp" layout_weight="1.2" textSize="11sp" singleLine="true"/>
                        <input id="key2" text="{{getFixedRoomCfg(2).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk3" checked="{{getFixedRoomCfg(3).enabled}}" w="36dp"/>
                        <input id="name3" text="{{getFixedRoomCfg(3).name}}" w="0dp" layout_weight="1.2" textSize="11sp" singleLine="true"/>
                        <input id="key3" text="{{getFixedRoomCfg(3).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk4" checked="{{getFixedRoomCfg(4).enabled}}" w="36dp"/>
                        <input id="name4" text="{{getFixedRoomCfg(4).name}}" w="0dp" layout_weight="1.2" textSize="11sp" singleLine="true"/>
                        <input id="key4" text="{{getFixedRoomCfg(4).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk5" checked="{{getFixedRoomCfg(5).enabled}}" w="36dp"/>
                        <input id="name5" text="{{getFixedRoomCfg(5).name}}" w="0dp" layout_weight="1.2" textSize="11sp" singleLine="true"/>
                        <input id="key5" text="{{getFixedRoomCfg(5).matchKey}}" w="0dp" layout_weight="1" textSize="11sp" singleLine="true"/>
                    </horizontal>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 3" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="8">
                <vertical>
                    <text text="二、压哨与鱼竿奖品过滤" textStyle="bold" textColor="#333333" textSize="12sp" marginBottom="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="压哨区间：" textSize="11sp" w="65dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '45')}}" w="40dp" textSize="11sp"/>
                        <text text="s 至 " textSize="11sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '60')}}" w="40dp" textSize="11sp"/>
                        <text text="s随机报名" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <Switch id="onlyRodToggle" text="只抢鱼竿 (点开福袋必须含“钓竿/竿”字样)" checked="{{storage.get('onlyRod', true)}}" textSize="11sp" margin="0 1"/>
                    <Switch id="reopenVerifyToggle" text="报名后二次点开福袋核实“任务已完成”" checked="{{storage.get('reopenVerify', true)}}" textSize="11sp" margin="0 1"/>
                    <Switch id="switchRoomToggle" text="开启跨直播间切换 (谁快开奖就守谁)" checked="{{storage.get('switchRoom', true)}}" textSize="11sp" margin="0 1"/>
                    <Switch id="randomLikeToggle" text="等待期间拟人连击点赞 2~10 下" checked="{{storage.get('randomLike', true)}}" textSize="11sp" margin="0 1"/>
                    <Switch id="autoHomeToggle" text="下播或超时无福袋自动退回桌面息屏" checked="{{storage.get('autoHome', true)}}" textSize="11sp" margin="0 1"/>

                    <text id="statText" text="累计真实参与：0 次 | 累计中奖：0 次" textSize="12sp" textColor="#0066CC" marginTop="3"/>
                    <text id="logText" text="最近状态：待启动..." textSize="10sp" textColor="#666666"/>
                    <button id="resetStatBtn" text="清零统计与缓存" style="Widget.AppCompat.Button.Borderless" w="auto" h="30dp" textSize="10sp"/>
                </vertical>
            </card>

            <horizontal marginTop="4">
                <button id="startBtn" text="保存配置并启动" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="44dp" textSize="14sp"/>
                <button id="stopBtn" text="停止运行" w="95dp" h="44dp" textSize="13sp" marginLeft="6"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局状态与资源回收 ====================
let workThread = null;
let floatWindow = null;
let ocrEngine = null;
let tempSkipBlacklist = {};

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
    tempSkipBlacklist = {};
    refreshStatUI();
    writeLog("统计数据与临时跳过记录已清零");
});

ui.stopBtn.on("click", () => {
    cleanupResources();
    writeLog("脚本已手动停止");
    toast("脚本已停止");
});

function saveUIConfigs() {
    storage.put("patrolMode", ui.modeDynamic.isChecked() ? "dynamic" : "fixed");
    let dynN = parseInt(ui.dynamicMaxN.text().trim()) || 6;
    storage.put("dynamicMaxN", Math.max(1, Math.min(10, dynN)));

    let chkIds = [ui.chk0, ui.chk1, ui.chk2, ui.chk3, ui.chk4, ui.chk5];
    let nameIds = [ui.name0, ui.name1, ui.name2, ui.name3, ui.name4, ui.name5];
    let keyIds = [ui.key0, ui.key1, ui.key2, ui.key3, ui.key4, ui.key5];

    for (let i = 0; i < 6; i++) {
        storage.put("fixed_room_" + i, {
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
    storage.put("reopenVerify", ui.reopenVerifyToggle.isChecked());
    storage.put("switchRoom", ui.switchRoomToggle.isChecked());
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
            tempSkipBlacklist = {};
            initOcrEngine();
            initRightSideFloaty();
            toast("启动成功！请切到抖音");
            sleep(1500);
            runPatrolEngine();
        } catch (err) {
            writeLog("运行异常: " + err);
        } finally {
            cleanupResources();
        }
    });
});

// ==================== 3. 紧凑型右侧悬浮窗（一行一个，绝无空隙） ====================

function initRightSideFloaty() {
    floatWindow = floaty.rawWindow(
        <frame bg="#CC000000" padding="4 3" cornerRadius="5dp">
            <vertical w="134dp">
                <horizontal gravity="center_vertical">
                    <text text="当前:" textColor="#AAAAAA" textSize="9sp"/>
                    <text id="fwCurName" text="识别中" textColor="#00FF7F" textSize="10sp" textStyle="bold" maxLines="1" ellipsize="end" marginLeft="2dp"/>
                </horizontal>
                <view bg="#33FFFFFF" h="1px" w="*" margin="0 2dp"/>
                <text id="fwRoomsList" text="" textColor="#FFFFFF" textSize="9.5sp" lineSpacingMultiplier="0.95"/>
                <view bg="#33FFFFFF" h="1px" w="*" margin="0 2dp"/>
                <text id="fwBottomStat" text="已抢:0次" textColor="#FFD700" textSize="8.5sp" maxLines="1" ellipsize="end"/>
            </vertical>
        </frame>
    );
    // 放在屏幕右侧、中间偏上 (X: 62% W, Y: 22% H)
    floatWindow.setPosition(Math.floor(device.width * 0.62), Math.floor(device.height * 0.22));
    floatWindow.setTouchable(false);
}

function updateRightSideFloaty(curSniffedTitle, activeRooms, actionStatus) {
    if (!floatWindow) return;
    let now = Date.now();
    let lines = [];

    if (activeRooms.length === 0) {
        lines.push("搜寻鱼竿房中...");
    } else {
        // 紧凑单行格式：1.汉鼎官方: 11:44(待)
        for (let i = 0; i < activeRooms.length; i++) {
            let r = activeRooms[i];
            let shortName = r.name.replace(/旗舰店|专卖店|官方店/g, "").slice(0, 4);

            let timeTag = "无福袋";
            if (!r.isLive) {
                timeTag = "已下播";
            } else if (r.currentBagEndAt > now) {
                let rem = Math.max(0, Math.round((r.currentBagEndAt - now) / 1000));
                let mm = Math.floor(rem / 60);
                let ss = rem % 60;
                let fmt = (mm < 10 ? "0" + mm : mm) + ":" + (ss < 10 ? "0" + ss : ss);

                if (r.isJoined) {
                    timeTag = fmt + "(锁)";
                } else if (r.isBadPrize) {
                    timeTag = fmt + "(跳)";
                } else {
                    timeTag = fmt + "(待)";
                }
            }
            lines.push((i + 1) + "." + shortName + ": " + timeTag);
        }
    }

    let joinCount = storage.get("joinCount", 0);
    let listText = lines.join("\n");

    ui.run(() => {
        if (!floatWindow) return;
        floatWindow.fwCurName.setText(curSniffedTitle || "未知房间");
        floatWindow.fwRoomsList.setText(listText);
        floatWindow.fwBottomStat.setText("已抢:" + joinCount + "次 | " + (actionStatus || "运行中"));
    });
}

// ==================== 4. OCR 引擎与防风控拟人点赞 ====================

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
        writeLog("OCR加载提示: " + e);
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

function safeClick(x, y, customMaxOffset) {
    let maxOff = customMaxOffset || 10;
    let minOff = Math.min(4, maxOff);
    let ox = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let oy = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let tx = Math.max(10, Math.min(device.width - 10, Math.floor(x + ox)));
    let ty = Math.max(10, Math.min(device.height - 10, Math.floor(y + oy)));

    press(tx, ty, random(45, 95));
    sleep(random(1300, 2800));
}

// 拟人连击点赞：随机 2~10 下，避开左侧商品、右侧小悬浮窗与底部弹幕
function humanBurstLike() {
    if (!storage.get("randomLike", true)) return;
    if (random(1, 100) > 60) return;

    let W = device.width;
    let H = device.height;
    let curX = random(Math.floor(W * 0.35), Math.floor(W * 0.55));
    let curY = random(Math.floor(H * 0.40), Math.floor(H * 0.55));

    let tapCount = random(2, 9);
    for (let i = 0; i < tapCount; i++) {
        let driftX = (random(0, 1) === 0 ? 1 : -1) * random(3, 8);
        let driftY = (random(0, 1) === 0 ? 1 : -1) * random(3, 8);
        curX = Math.max(Math.floor(W * 0.30), Math.min(Math.floor(W * 0.56), curX + driftX));
        curY = Math.max(Math.floor(H * 0.36), Math.min(Math.floor(H * 0.58), curY + driftY));

        press(curX, curY, random(35, 68));
        sleep(random(75, 140));
    }
    sleep(random(1000, 2200));
}

// ==================== 5. 严格通配符匹配与真名嗅探 ====================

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

function createRoomEntry(slotIdx, name, matchKey) {
    return {
        slotIdx: slotIdx,
        name: name,
        matchKey: matchKey,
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
    };
}

function initActiveRoomsByMode() {
    let mode = storage.get("patrolMode", "fixed");
    if (mode === "dynamic") return [];

    let list = [];
    for (let i = 0; i < 6; i++) {
        let cfg = getFixedRoomCfg(i);
        if (cfg && cfg.enabled) {
            list.push(createRoomEntry(i, cfg.name, cfg.matchKey));
        }
    }
    if (list.length === 0) {
        let c0 = getFixedRoomCfg(0);
        list.push(createRoomEntry(0, c0.name, c0.matchKey));
    }
    return list;
}

function computeBagId(roomName, endTimestampMs) {
    if (!endTimestampMs || endTimestampMs <= 0) return roomName + "_none";
    let bucket = Math.round(endTimestampMs / 35000);
    return roomName + "_b_" + bucket;
}

function addTempBlacklist(rawTitle, minutes) {
    if (!rawTitle) return;
    let cleanKey = rawTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "").slice(0, 4);
    if (cleanKey.length >= 2) {
        tempSkipBlacklist[cleanKey] = Date.now() + minutes * 60 * 1000;
        writeLog("暂跳过[" + cleanKey + "] " + minutes + "分");
    }
}

function isInTempBlacklist(textStr) {
    if (!textStr) return false;
    let now = Date.now();
    for (let key in tempSkipBlacklist) {
        if (tempSkipBlacklist[key] > now) {
            if (textStr.indexOf(key) !== -1) return true;
        } else {
            delete tempSkipBlacklist[key];
        }
    }
    return false;
}

/**
 * 实时嗅探直播间名称 (严格匹配品牌，杜绝美人鱼被误判为汉鼎)
 */
function sniffCurrentRoom(W, H, activeRooms) {
    let roiL = Math.floor(W * 0.10);
    let roiT = Math.floor(H * 0.038);
    let roiW = Math.floor(W * 0.45);
    let roiH = Math.floor(H * 0.045);

    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let titleParts = [];
    for (let i = 0; i < res.length; i++) {
        let t = res[i].text;
        if (t.indexOf("旗舰") !== -1 || t.indexOf("口碑") !== -1 || t.indexOf("好评") !== -1 || t.indexOf("服务") !== -1) {
            continue;
        }
        titleParts.push(t);
    }
    let combinedTitle = titleParts.join("").replace(/\s+/g, "");

    // 优先严格匹配已激活的房间
    for (let i = 0; i < activeRooms.length; i++) {
        if (isWildcardMatch(combinedTitle, activeRooms[i].matchKey)) {
            return { matchedIdx: i, displayTitle: activeRooms[i].name, rawCleanTitle: combinedTitle };
        }
    }

    let cleanName = combinedTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    let shortDisplay = cleanName ? (cleanName.length > 6 ? cleanName.slice(0, 6) + ".." : cleanName) : "其他直播间";
    return { matchedIdx: -1, displayTitle: shortDisplay, rawCleanTitle: cleanName };
}

// ==================== 6. 核心调度主引擎 ====================

function runPatrolEngine() {
    let W = device.width;
    let H = device.height;
    let isDynamicMode = (storage.get("patrolMode", "fixed") === "dynamic");
    let targetMaxN = isDynamicMode ? storage.get("dynamicMaxN", 6) : 6;
    let activeRooms = initActiveRoomsByMode();
    let curIdx = 0;
    let curSniffedTitle = activeRooms.length > 0 ? activeRooms[0].name : "待检测";

    const MIN_STAY_MS = 18000;
    const SWITCH_COOLDOWN_MS = 20000;
    let lastSwitchAt = 0;
    let lastFoundBagGlobalAt = Date.now();

    if (!textContains("正在直播").findOne(300)) {
        waitRoomReadyFaster(curSniffedTitle, activeRooms, W, H, 8);
    }

    while (true) {
        let maxIdleMs = 15 * 60 * 1000;
        if (Date.now() - lastFoundBagGlobalAt > maxIdleMs) {
            writeLog("超时无鱼竿福袋，退回桌面");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "超时回桌面");
            if (storage.get("autoHome", true)) {
                home();
                device.cancelKeepingAwake();
            }
            break;
        }

        // 若当前处于“正在直播”关注列表页，按规则滑屏进房
        if (textContains("正在直播").findOne(300)) {
            if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
                updateRightSideFloaty("关注列表", activeRooms, "搜寻新鱼竿房");
                enterUnexploredRoomFromList(activeRooms, W, H);
                waitRoomReadyFaster("新直播间", activeRooms, W, H, 8);
            } else if (activeRooms.length > 0) {
                let bestIdx = pickBestRoomByCountdown(activeRooms, -1);
                let targetIdx = bestIdx !== -1 ? bestIdx : 0;
                switchByCloseToLiveList(activeRooms[targetIdx], activeRooms, W, H);
                curIdx = targetIdx;
                activeRooms[curIdx].lastEnterAt = Date.now();
                waitRoomReadyFaster(activeRooms[curIdx].name, activeRooms, W, H, 9);
            }
        }

        // 1. 嗅探当前直播间
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        curSniffedTitle = sniff.displayTitle;

        // 动态模式处理未知房间
        if (isDynamicMode && sniff.matchedIdx === -1) {
            if (activeRooms.length < targetMaxN) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, "探测福袋奖品");
                let probeRes = probeNewRoomForRod(W, H, sniff, activeRooms);
                if (probeRes.addedIdx !== -1) {
                    lastFoundBagGlobalAt = Date.now();
                    curIdx = probeRes.addedIdx;
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    refreshStatUI();
                } else {
                    moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
                    continue;
                }
            } else {
                moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
                continue;
            }
        } else if (sniff.matchedIdx !== -1) {
            curIdx = sniff.matchedIdx;
        } else if (!isDynamicMode && sniff.matchedIdx === -1) {
            // 指定名单模式下误入了其他房间（如美人鱼），立即退回关注列表找目标房！
            writeLog("误入非目标直播间[" + curSniffedTitle + "]，立即退出");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "纠错退出中");
            safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
            sleep(1500);
            continue;
        }

        if (activeRooms.length === 0) {
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
            continue;
        }

        let curRoom = activeRooms[curIdx] || activeRooms[0];

        // 2. 清理开奖弹窗
        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            updateRightSideFloaty(curSniffedTitle, activeRooms, "开奖已清理");
            sleep(random(4000, 6000));
        }

        // 3. 检查下播
        if (checkIsStreamClosed()) {
            writeLog(curRoom.name + " 已下播");
            if (isDynamicMode) {
                activeRooms.splice(curIdx, 1);
                curIdx = 0;
            } else {
                curRoom.isLive = false;
                curRoom.currentBagEndAt = 0;
                curRoom.isJoined = false;
            }
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, curIdx, W, H);
            continue;
        }

        // 4. 扫描左上角福袋（包含通配符节点与 OCR 平滑倒计时）
        updateRightSideFloaty(curSniffedTitle, activeRooms, "扫描福袋中");
        let topBag = findTopLeftFudai(W, H);

        if (topBag) {
            lastFoundBagGlobalAt = Date.now();
            curRoom.noBagPolls = 0;

            if (topBag.remainSec > 3) {
                curRoom.currentBagEndAt = Date.now() + topBag.remainSec * 1000;
            }

            if (curRoom.currentBagEndAt > 0 && Date.now() > curRoom.currentBagEndAt + 5000) {
                resetRoomBagState(curRoom);
            }

            let curBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
            let needOpenInspect = (curRoom.inspectedBagId !== curBagId) || (topBag.remainSec === 0 && curRoom.currentBagEndAt <= Date.now());
            let remSecNow = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 999;
            let inLastMinuteWindow = (!curRoom.isJoined && !curRoom.isBadPrize && remSecNow <= curRoom.targetJoinSec && remSecNow > 2);

            if (needOpenInspect || inLastMinuteWindow) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, inLastMinuteWindow ? "压哨报名" : "查验鱼竿");
                safeClick(topBag.x, topBag.y, 6);
                inspectAndJoinInsidePopup(W, H, curRoom);
                refreshStatUI();
            }
        } else {
            // 平滑平息机制：如果之前记录的时间还在倒计时中，不要立即报错
            if (curRoom.currentBagEndAt > Date.now()) {
                curRoom.noBagPolls = 0;
            } else {
                curRoom.noBagPolls += 1;
                resetRoomBagState(curRoom);
            }
            updateRightSideFloaty(curSniffedTitle, activeRooms, "监控中");
        }

        // 5. 调度策略：压哨锁房 / 切房比时
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;
        let switchEnabled = storage.get("switchRoom", true);

        // 5.1 压哨锁房：已报名或剩余 < 80 秒，锁死等待开奖
        if (curRoom.isLive && !curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= curRoom.targetJoinSec + 25)) {
            humanBurstLike();
            let waitMs = (remSec <= curRoom.targetJoinSec + 10) ? random(3000, 5000) : random(7000, 10000);
            let modeStr = curRoom.isJoined ? ("锁房中:" + remSec + "s") : ("待压哨:" + remSec + "s");
            updateRightSideFloaty(curSniffedTitle, activeRooms, modeStr);
            sleep(waitMs);
            continue;
        }

        // 5.2 非鱼竿或无福袋换血
        if (isDynamicMode && (curRoom.isBadPrize || curRoom.noBagPolls >= 3)) {
            writeLog("换血移出: " + curRoom.name);
            addTempBlacklist(curRoom.name, 15);
            activeRooms.splice(curIdx, 1);
            curIdx = 0;
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
            lastSwitchAt = Date.now();
            continue;
        }

        // 5.3 比对谁先开奖
        let stayTime = now - curRoom.lastEnterAt;
        let cooldownOk = (now - lastSwitchAt >= SWITCH_COOLDOWN_MS);

        if (curRoom.isBadPrize || curRoom.noBagPolls >= 3 || (remSec > curRoom.targetJoinSec + 30 && stayTime >= MIN_STAY_MS)) {
            if (curRoom.noBagPolls >= 3) curRoom.noBagPolls = 0;

            let bestNextIdx = pickBestRoomByCountdown(activeRooms, curIdx);
            if (switchEnabled && bestNextIdx !== -1 && (curRoom.isBadPrize || cooldownOk)) {
                writeLog("切换至更优房: " + activeRooms[bestNextIdx].name);
                updateRightSideFloaty(curSniffedTitle, activeRooms, "切往更优房");
                if (switchByCloseToLiveList(activeRooms[bestNextIdx], activeRooms, W, H)) {
                    curIdx = bestNextIdx;
                    lastSwitchAt = Date.now();
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyFaster(activeRooms[curIdx].name, activeRooms, W, H, 10);
                    continue;
                }
            }
        }

        // 6. 拟人点赞
        humanBurstLike();

        // 7. 轮询等待
        let pollMs = random(7000, 11000);
        updateRightSideFloaty(curSniffedTitle, activeRooms, "监控中(" + Math.round(pollMs / 1000) + "s)");
        sleep(pollMs);
    }
}

// ==================== 7. 解决不滑屏与误进美人鱼的核心函数 ====================

/**
 * 严格按照品牌匹配退回关注列表找房，若在第一屏未找到目标汉鼎，自动向下滚动翻找！
 */
function switchByCloseToLiveList(targetRoom, activeRooms, W, H) {
    if (!textContains("正在直播").findOne(300)) {
        safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
        sleep(random(1200, 1800));
    }

    if (!textContains("正在直播").findOne(600) && !textContains("直播中").findOne(600)) {
        back();
        sleep(random(1400, 2000));
    }

    // 从 matchKey 中提取必须包含的核心关键词数组（例如 "汉鼎*官方*" 拆分为 ["汉鼎", "官方"]）
    let requiredWords = targetRoom.matchKey.split("*").map(s => s.trim()).filter(s => s.length > 0);

    for (let page = 0; page < 4; page++) {
        let listTop = Math.floor(H * 0.16);
        let listHeight = Math.floor(H * 0.74);
        let res = recognizeRegion(0, listTop, W, listHeight);

        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text.replace(/\s+/g, "");

            // 严格多词校验：必须同时包含关键词（例如同时包含“汉鼎”和“官方”，绝不能只有“官方”）
            let allMatch = true;
            for (let k = 0; k < requiredWords.length; k++) {
                if (txt.indexOf(requiredWords[k]) === -1) {
                    allMatch = false;
                    break;
                }
            }

            if (allMatch) {
                let tx = res[i].bounds.centerX();
                let ty = res[i].bounds.centerY() + listTop - 65;
                writeLog("在列表第" + (page + 1) + "屏找到: " + targetRoom.name);
                safeClick(tx, ty, 10);
                sleep(random(1500, 2200));
                targetRoom.failEnterCount = 0;
                return true;
            }
        }

        // 第一屏没找到目标汉鼎卡片，必须向下滑动（模拟手指从下往上滑）！
        writeLog("第" + (page + 1) + "屏未见目标，滑动翻看下排直播间...");
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.72), Math.floor(W * 0.5), Math.floor(H * 0.28), random(350, 480));
        sleep(random(1500, 2000));
    }

    targetRoom.failEnterCount += 1;
    writeLog("未能在列表中找到: " + targetRoom.name);
    return false;
}

/**
 * 扫描左上角福袋：包含通配符正则与文字兜底
 */
function findTopLeftFudai(W, H) {
    let timeReg = /.*(\d{1,2})\s*[:：]\s*(\d{2}).*/;
    let roiL = 0;
    let roiT = Math.floor(H * 0.09);
    let roiW = Math.floor(W * 0.55);
    let roiH = Math.floor(H * 0.13);

    // 1. 无障碍节点通配符匹配
    let node = descMatches(timeReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(200) ||
               textMatches(timeReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(200);
    if (node) {
        let b = node.bounds();
        let txt = node.desc() || node.text() || "";
        let m = txt.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
        let sec = m ? (parseInt(m[1]) * 60 + parseInt(m[2])) : 0;
        if (sec > 3) {
            return { x: b.centerX(), y: b.centerY() - 20, remainSec: sec };
        }
    }

    // 2. 检查是否有带“福袋/待参与/已参与”文字的节点
    let bagNode = descContains("福袋").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(150) ||
                   descContains("待参与").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(150) ||
                   descContains("已参与").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(150);
    if (bagNode) {
        let b = bagNode.bounds();
        return { x: b.centerX(), y: b.centerY() - 20, remainSec: 0 };
    }

    // 3. 局部 OCR 扫描
    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let fallback = null;

    for (let i = 0; i < res.length; i++) {
        let t = res[i].text;
        let m = t.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
        if (m) {
            let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
            if (sec > 3) {
                return {
                    x: res[i].bounds.centerX(),
                    y: res[i].bounds.centerY() + roiT - 20,
                    remainSec: sec
                };
            }
        }
        if (t.indexOf("待参与") !== -1 || t.indexOf("已参与") !== -1 || t.indexOf("福袋") !== -1) {
            fallback = {
                x: res[i].bounds.centerX(),
                y: res[i].bounds.centerY() + roiT - 20,
                remainSec: 0
            };
        }
    }
    return fallback;
}

// 检查是否为鱼竿
function checkIsTargetFishingRod(prizeText) {
    if (!prizeText) return true;
    let whiteArr = ["钓竿", "鱼竿", "综合竿", "台钓", "手竿", "竿"];
    let blackArr = ["竿包", "支架", "浮漂", "鱼线", "线组", "鱼护", "钓伞"];

    let cleaned = prizeText;
    for (let i = 0; i < blackArr.length; i++) {
        cleaned = cleaned.split(blackArr[i]).join("");
    }
    for (let i = 0; i < whiteArr.length; i++) {
        if (cleaned.indexOf(whiteArr[i]) !== -1) return true;
    }
    return false;
}

function inspectAndJoinInsidePopup(W, H, curRoom) {
    let popTop = Math.floor(H * 0.48);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.48));
    if (!res || res.length === 0) return;

    let fullPopupText = "";
    let prizeAreaText = "";

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        let absY = res[i].bounds.centerY() + popTop;
        fullPopupText += txt + " ";

        if (absY >= H * 0.56 && absY <= H * 0.76) {
            prizeAreaText += txt + " ";
        }
        let m = txt.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
        if (m) {
            let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
            if (sec > 0) curRoom.currentBagEndAt = Date.now() + sec * 1000;
        }
    }

    curRoom.inspectedBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);

    if (fullPopupText.indexOf("任务已完成") !== -1 || fullPopupText.indexOf("请勿离开直播间") !== -1) {
        if (!curRoom.isJoined) {
            curRoom.isJoined = true;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("核实已报名 [" + curRoom.name + "]");
        }
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    if (storage.get("onlyRod", true) && fullPopupText.indexOf("福袋") !== -1) {
        if (!checkIsTargetFishingRod(prizeAreaText)) {
            curRoom.isBadPrize = true;
            writeLog("非鱼竿奖品跳过: " + prizeAreaText.trim().slice(0, 8));
            safeClick(W * 0.5, H * 0.25, 12);
            return;
        } else {
            curRoom.isBadPrize = false;
        }
    }

    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;
    if (remainSec > curRoom.targetJoinSec) {
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("一键发表评论") !== -1 || txt.indexOf("发表评论") !== -1 || txt.indexOf("参与福袋") !== -1) {
            let btnX = res[i].bounds.centerX();
            let btnY = res[i].bounds.centerY() + popTop;
            writeLog("压哨点击报名(" + remainSec + "s)");
            safeClick(btnX, btnY, 10);

            if (storage.get("reopenVerify", true)) {
                sleep(1200);
                let bagAgain = findTopLeftFudai(W, H);
                if (bagAgain) {
                    safeClick(bagAgain.x, bagAgain.y, 6);
                    let verifyRes = recognizeRegion(0, Math.floor(H * 0.65), W, Math.floor(H * 0.32));
                    let verifyText = verifyRes.map(r => r.text).join(" ");
                    if (verifyText.indexOf("任务已完成") !== -1 || verifyText.indexOf("请勿离开直播间") !== -1) {
                        curRoom.isJoined = true;
                        storage.put("joinCount", storage.get("joinCount", 0) + 1);
                        writeLog("✅ 二次核验通过！已锁房");
                    }
                    safeClick(W * 0.5, H * 0.25, 12);
                }
            } else {
                curRoom.isJoined = true;
                storage.put("joinCount", storage.get("joinCount", 0) + 1);
            }
            return;
        }
    }

    safeClick(W * 0.5, H * 0.25, 12);
}

function probeNewRoomForRod(W, H, sniffInfo, activeRooms) {
    let rawTitle = sniffInfo.rawCleanTitle || "";
    if (isInTempBlacklist(rawTitle)) return { addedIdx: -1 };

    let topBag = findTopLeftFudai(W, H);
    if (!topBag) {
        sleep(3500);
        topBag = findTopLeftFudai(W, H);
    }
    if (!topBag) {
        addTempBlacklist(rawTitle, 12);
        return { addedIdx: -1 };
    }

    safeClick(topBag.x, topBag.y, 6);
    let popTop = Math.floor(H * 0.48);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.48));
    if (!res || res.length === 0) {
        addTempBlacklist(rawTitle, 10);
        return { addedIdx: -1 };
    }

    let prizeAreaText = "";
    let parsedSec = topBag.remainSec || 0;
    for (let i = 0; i < res.length; i++) {
        let absY = res[i].bounds.centerY() + popTop;
        if (absY >= H * 0.56 && absY <= H * 0.76) {
            prizeAreaText += res[i].text + " ";
        }
        let m = res[i].text.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
        if (m) parsedSec = parseInt(m[1]) * 60 + parseInt(m[2]);
    }

    if (storage.get("onlyRod", true) && !checkIsTargetFishingRod(prizeAreaText)) {
        safeClick(W * 0.5, H * 0.25, 12);
        addTempBlacklist(rawTitle, 20);
        return { addedIdx: -1 };
    }

    let roomName = rawTitle ? rawTitle.slice(0, 6) : ("鱼竿店" + (activeRooms.length + 1));
    let keyPrefix = rawTitle ? rawTitle.slice(0, 3) : roomName;
    let newRoom = createRoomEntry(activeRooms.length, roomName, keyPrefix + "*");
    if (parsedSec > 0) newRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
    newRoom.inspectedBagId = computeBagId(newRoom.name, newRoom.currentBagEndAt);

    activeRooms.push(newRoom);
    writeLog("🎯 纳入新鱼竿房: " + roomName);

    if (parsedSec > 0 && parsedSec <= newRoom.targetJoinSec) {
        inspectAndJoinInsidePopup(W, H, newRoom);
    } else {
        safeClick(W * 0.5, H * 0.25, 12);
    }
    return { addedIdx: activeRooms.length - 1 };
}

function hasUrgentRoomInQueue(activeRooms) {
    let now = Date.now();
    for (let i = 0; i < activeRooms.length; i++) {
        let r = activeRooms[i];
        if (!r.isLive || r.isBadPrize) continue;
        let rem = (r.currentBagEndAt - now) / 1000;
        if (rem > 5 && rem <= r.targetJoinSec + 25) return true;
    }
    return false;
}

function moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, curIdx, W, H) {
    if (activeRooms.length > 0) {
        let nextIdx = pickBestRoomByCountdown(activeRooms, curIdx);
        if (nextIdx === -1) nextIdx = 0;
        switchByCloseToLiveList(activeRooms[nextIdx], activeRooms, W, H);
    } else {
        discoverNextCandidateRoom(activeRooms, W, H);
    }
}

function discoverNextCandidateRoom(activeRooms, W, H) {
    enterUnexploredRoomFromList(activeRooms, W, H);
    waitRoomReadyFaster("探寻新房", activeRooms, W, H, 8);
}

function enterUnexploredRoomFromList(activeRooms, W, H) {
    if (!textContains("正在直播").findOne(300)) {
        safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
        sleep(1500);
    }
    if (!textContains("正在直播").findOne(600) && !textContains("直播中").findOne(600)) {
        back();
        sleep(1800);
    }

    for (let page = 0; page < 3; page++) {
        let listTop = Math.floor(H * 0.16);
        let res = recognizeRegion(0, listTop, W, Math.floor(H * 0.74));

        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text;
            if (txt.length < 3 || txt.indexOf("直播") !== -1 || txt.indexOf("卖货") !== -1) continue;
            let isShop = (txt.indexOf("店") !== -1 || txt.indexOf("钓") !== -1 || txt.indexOf("渔") !== -1 || txt.indexOf("汉鼎") !== -1);
            if (!isShop || isInTempBlacklist(txt)) continue;

            let inQueue = false;
            for (let k = 0; k < activeRooms.length; k++) {
                if (isWildcardMatch(txt, activeRooms[k].matchKey)) { inQueue = true; break; }
            }
            if (inQueue) continue;

            let tx = res[i].bounds.centerX();
            let ty = res[i].bounds.centerY() + listTop - 65;
            safeClick(tx, ty, 10);
            return true;
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.74), Math.floor(W * 0.5), Math.floor(H * 0.28), 400);
        sleep(1600);
    }
    return false;
}

function resetRoomBagState(room) {
    room.currentBagEndAt = 0;
    room.inspectedBagId = "";
    room.isJoined = false;
    room.isBadPrize = false;
    room.targetJoinSec = generateRandomJoinSec();
}

function pickBestRoomByCountdown(activeRooms, curIdx) {
    let now = Date.now();
    let curRem = (curIdx >= 0 && curIdx < activeRooms.length && activeRooms[curIdx].currentBagEndAt > now)
        ? (activeRooms[curIdx].currentBagEndAt - now) / 1000 : 9999;

    let soonestIdx = -1;
    let soonestRem = (curIdx >= 0 && curIdx < activeRooms.length && activeRooms[curIdx].isBadPrize) ? 9999 : (curRem - 20);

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

    for (let i = 1; i <= activeRooms.length; i++) {
        let idx = (Math.max(0, curIdx) + i) % activeRooms.length;
        if (idx === curIdx) continue;
        let r = activeRooms[idx];
        if (!r.isLive || r.failEnterCount >= 3) continue;
        if (r.currentBagEndAt <= now && (now - r.lastEnterAt > 35000)) return idx;
    }
    return -1;
}

function checkAndClearResultPopup(W, H, curRoom) {
    let offsetY = Math.floor(H * 0.35);
    let res = recognizeRegion(0, offsetY, W, Math.floor(H * 0.50));
    if (!res || res.length === 0) return "NONE";

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("我知道了") !== -1 || txt.indexOf("知道了") !== -1) {
            safeClick(res[i].bounds.centerX(), res[i].bounds.centerY() + offsetY, 10);
            resetRoomBagState(curRoom);
            return "CLOSED_RESULT";
        }
    }

    let fullText = res.map(r => r.text).join(" ");
    let isWin = (fullText.indexOf("立即领取") !== -1 || fullText.indexOf("填写地址") !== -1) ||
                (fullText.indexOf("恭喜") !== -1 && fullText.indexOf("未中奖") === -1 && fullText.indexOf("中奖") !== -1);
    if (isWin) {
        storage.put("winCount", storage.get("winCount", 0) + 1);
        writeLog("🎉 恭喜中奖！");
        device.vibrate(3000);
        resetRoomBagState(curRoom);
        return "WIN";
    }
    return "NONE";
}

function checkIsStreamClosed() {
    let node = textContains("直播已结束").findOne(200) || textContains("已下播").findOne(200);
    return node != null;
}

function waitRoomReadyFaster(titleStr, activeRooms, W, H, maxWaitSec) {
    let start = Date.now();
    while ((Date.now() - start) < maxWaitSec * 1000) {
        let sec = Math.round((Date.now() - start) / 1000);
        updateRightSideFloaty(titleStr, activeRooms, "加载中(" + sec + "s)");
        let bag = findTopLeftFudai(W, H);
        if (bag) return bag;
        sleep(1200);
    }
    return null;
}