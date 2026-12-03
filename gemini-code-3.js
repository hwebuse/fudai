"ui";

/**
 * 抖音鱼竿多直播间福袋助手 v6.0 (双模式终极完整版)
 * 
 * 包含全部核心特性：
 * 1. [双巡查模式] 支持“指定1~6个固定直播间” 或 “仅设数字N，全自动寻找抽鱼竿的直播间凑满N个”
 * 2. [右侧动态悬浮窗] 位于屏幕右侧中间靠上(X:59%, Y:22%)，按实际队列数量动态伸缩，空位自动隐藏
 * 3. [蓝框全覆盖扫描] 左上角福袋扫描范围扩至 X:0~55%, Y:9~22%，兼容倒计时与“待参与/已参与”轮播字样
 * 4. [鱼竿奖品过滤] 点开福袋扫描奖品区，必含“钓竿/鱼竿/竿”且排除“竿包/浮漂/伞”等配件才纳入计时
 * 5. [45~60秒压哨报名+二次开窗核验] 平时只记时间谁快抽守谁；进入最后45~60秒随机压哨点“一键发表评论”，
 *    随后再次点开福袋核实底部变为“任务已完成/请勿离开直播间”，核验通过才计数并原地锁房等开奖
 * 6. [双切房与刷新方式] 支持“点右上角X退回关注正在直播列表进(支持自动下翻找新房)”或“上下滑动轮播”
 * 7. [高频拟人连击点赞] 停留期间每隔 8~16 秒随机连点 2~10 下，带 ±3~9px 手抖微漂移与 75~140ms 真人间隔
 */

let storage = storages.create("fishing_rod_fudai_v6");

// 默认预设的 6 个固定直播间
const DEFAULT_FIXED_ROOMS = [
    { enabled: true,  name: "汉鼎官方旗舰店", matchKey: "官方*" },
    { enabled: true,  name: "汉鼎户外旗舰店", matchKey: "户外*" },
    { enabled: false, name: "沃鼎官方旗舰店", matchKey: "沃鼎*" },
    { enabled: false, name: "光威鑫东专卖店", matchKey: "光威*" },
    { enabled: false, name: "富源百川官方店", matchKey: "富源*" },
    { enabled: false, name: "化氏官方旗舰店", matchKey: "化氏*" }
];

function getFixedRoomCfg(idx) {
    let saved = storage.get("fixed_room_" + idx, null);
    return saved ? saved : DEFAULT_FIXED_ROOMS[idx];
}

// ==================== 1. UI 可视化配置界面 ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音鱼竿福袋助手 v6.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

            {/* 一、巡查模式选择：动态发现N个 vs 指定1~6个 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、选择巡查模式" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="patrolModeGroup" orientation="vertical">
                        <radio id="modeDynamic" text="模式A：全自动巡查模式 (自动找抽鱼竿的直播间)" checked="{{storage.get('patrolMode', 'fixed') === 'dynamic'}}" textSize="12sp"/>
                        <radio id="modeFixed" text="模式B：指定名单模式 (按下方勾选的1~6个直播间)" checked="{{storage.get('patrolMode', 'fixed') === 'fixed'}}" textSize="12sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical" bg="#EEF6FF" padding="6 4" marginTop="4">
                        <text text="【模式A设置】自动巡查鱼竿直播间数量：" textSize="12sp" textColor="#0055AA"/>
                        <input id="dynamicMaxN" inputType="number" text="{{storage.get('dynamicMaxN', '6')}}" w="45dp" textSize="13sp" gravity="center"/>
                        <text text="个" textSize="12sp" textColor="#0055AA"/>
                    </horizontal>

                    <text text="【模式B设置】指定直播间列表 (匹配词支持 * 号忽略截断)：" textSize="11sp" textColor="#666666" marginTop="6"/>
                    <horizontal bg="#EEEEEE" padding="4 2">
                        <text text="启用" w="40dp" textSize="11sp" textColor="#666666"/>
                        <text text="浮窗显示名称" w="0dp" layout_weight="1.3" textSize="11sp" textColor="#666666"/>
                        <text text="画面匹配词" w="0dp" layout_weight="1" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <checkbox id="chk0" checked="{{getFixedRoomCfg(0).enabled}}" w="40dp"/>
                        <input id="name0" text="{{getFixedRoomCfg(0).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key0" text="{{getFixedRoomCfg(0).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk1" checked="{{getFixedRoomCfg(1).enabled}}" w="40dp"/>
                        <input id="name1" text="{{getFixedRoomCfg(1).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key1" text="{{getFixedRoomCfg(1).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk2" checked="{{getFixedRoomCfg(2).enabled}}" w="40dp"/>
                        <input id="name2" text="{{getFixedRoomCfg(2).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key2" text="{{getFixedRoomCfg(2).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk3" checked="{{getFixedRoomCfg(3).enabled}}" w="40dp"/>
                        <input id="name3" text="{{getFixedRoomCfg(3).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key3" text="{{getFixedRoomCfg(3).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk4" checked="{{getFixedRoomCfg(4).enabled}}" w="40dp"/>
                        <input id="name4" text="{{getFixedRoomCfg(4).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key4" text="{{getFixedRoomCfg(4).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk5" checked="{{getFixedRoomCfg(5).enabled}}" w="40dp"/>
                        <input id="name5" text="{{getFixedRoomCfg(5).name}}" w="0dp" layout_weight="1.3" textSize="12sp" singleLine="true"/>
                        <input id="key5" text="{{getFixedRoomCfg(5).matchKey}}" w="0dp" layout_weight="1" textSize="12sp" singleLine="true"/>
                    </horizontal>
                </vertical>
            </card>

            {/* 二、压哨报名、奖品过滤与切房设置 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、压哨报名、鱼竿过滤与切房方式" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    
                    <horizontal gravity="center_vertical">
                        <text text="压哨报名区间：" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '45')}}" w="45dp" textSize="12sp"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '60')}}" w="45dp" textSize="12sp"/>
                        <text text="秒随机报名" textSize="12sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="onlyRodToggle" text="只抢鱼竿 (点开福袋检测含“钓竿/竿”才算时间)" checked="{{storage.get('onlyRod', true)}}" textSize="12sp" margin="0 2"/>
                    <horizontal gravity="center_vertical">
                        <text text="奖品必含词：" textSize="12sp" w="85dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', '钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除配件词：" textSize="12sp" w="85dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', '竿包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>

                    <Switch id="reopenVerifyToggle" text="报名后再次点开福袋确认“任务已完成”(防假报名)" checked="{{storage.get('reopenVerify', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="switchRoomToggle" text="开启多直播间智能切换 (谁快开奖就守谁)" checked="{{storage.get('switchRoom', true)}}" textSize="12sp" margin="0 2"/>

                    <text text="切换直播间与寻找新直播间方式：" textSize="12sp" textColor="#444444" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="vertical">
                        <radio id="methodCloseList" text="方式1：点右上角X从关注“正在直播”列表进 (推荐)" checked="{{storage.get('switchMethod', 'list') === 'list'}}" textSize="12sp"/>
                        <radio id="methodSwipeStream" text="方式2：在直播间上下滑动轮播切换" checked="{{storage.get('switchMethod', 'list') === 'swipe'}}" textSize="12sp"/>
                    </radiogroup>
                    <horizontal gravity="center_vertical">
                        <text text="单次最多下滑：" textSize="12sp" w="95dp"/>
                        <input id="maxSwipeCount" inputType="number" text="{{storage.get('maxSwipeCount', '5')}}" w="45dp" textSize="12sp"/>
                        <text text="个直播间 | 无福袋超时：" textSize="12sp"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin', '15')}}" w="45dp" textSize="12sp"/>
                        <text text="分" textSize="12sp"/>
                    </horizontal>
                </vertical>
            </card>

            {/* 三、拟人连击点赞与统计看板 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、拟人连击点赞与数据看板" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="randomLikeToggle" text="在直播间偶尔随机连点 2~10 下点赞 (带手抖偏移)" checked="{{storage.get('randomLike', true)}}" textSize="12sp"/>
                    <Switch id="autoHomeToggle" text="全部下播或超时无福袋自动退回桌面息屏" checked="{{storage.get('autoHome', true)}}" textSize="12sp"/>
                    
                    <text id="statText" text="累计真实参与：0 次 | 累计中奖：0 次" textSize="13sp" textColor="#0066CC" marginTop="4"/>
                    <text id="logText" text="最近状态：等待启动..." textSize="11sp" textColor="#666666" marginTop="2"/>
                    <button id="resetStatBtn" text="清零统计与临时黑名单缓存" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                </vertical>
            </card>

            <horizontal marginTop="6">
                <button id="startBtn" text="保存并启动脚本" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
                <button id="stopBtn" text="停止运行" w="105dp" h="46dp" textSize="14sp" marginLeft="8"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局状态与资源回收 ====================
let workThread = null;
let floatWindow = null;
let ocrEngine = null;
let tempSkipBlacklist = {}; // 记录非鱼竿或无福袋的直播间名 -> 过期时间戳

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
    storage.put("dynamicMaxN", Math.max(1, Math.min(12, dynN)));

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
            tempSkipBlacklist = {};
            initOcrEngine();
            initRightSideFloaty();
            toast("启动成功！请切换到抖音");
            sleep(2000);
            runPatrolEngine();
        } catch (err) {
            writeLog("运行异常终止: " + err);
        } finally {
            cleanupResources();
        }
    });
});

// ==================== 3. 右侧中间偏上动态悬浮窗 ====================

function initRightSideFloaty() {
    floatWindow = floaty.rawWindow(
        <frame bg="#B8000000" padding="7" cornerRadius="7dp">
            <vertical w="145dp">
                <text text="当前直播间：" textColor="#CCCCCC" textSize="10sp"/>
                <text id="fwCurName" text="正在识别..." textColor="#00FF7F" textSize="11sp" textStyle="bold" maxLines="1" ellipsize="end"/>
                <view bg="#44FFFFFF" h="1px" w="*" margin="0 3dp"/>
                <text id="fwRoomsList" text="初始化队列..." textColor="#FFFFFF" textSize="10sp" lineSpacingMultiplier="1.15"/>
                <view bg="#44FFFFFF" h="1px" w="*" margin="0 3dp"/>
                <text id="fwBottomStat" text="已抢:0次 | 待机" textColor="#FFD700" textSize="9sp" maxLines="1" ellipsize="end"/>
            </vertical>
        </frame>
    );
    // 屏幕右边、中间靠上 (X: 59% W, Y: 22% H)
    floatWindow.setPosition(Math.floor(device.width * 0.59), Math.floor(device.height * 0.22));
    floatWindow.setTouchable(false);
}

function updateRightSideFloaty(curSniffedTitle, activeRooms, actionStatus) {
    if (!floatWindow) return;
    let now = Date.now();
    let lines = [];

    if (activeRooms.length === 0) {
        lines.push("正在搜寻鱼竿直播间...");
    } else {
        // 严格按当前有效队列数量渲染，没有的槽位自动为空不显示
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

// ==================== 4. OCR 与防风控拟人交互 ====================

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

// 拟人连击点赞：随机连点 2~10 下，间隔 75~140ms，带 ±3~9px 手抖漂移
function humanBurstLike() {
    if (!storage.get("randomLike", true)) return;
    if (random(1, 100) > 60) return;

    let W = device.width;
    let H = device.height;
    let curX = random(Math.floor(W * 0.35), Math.floor(W * 0.55));
    let curY = random(Math.floor(H * 0.40), Math.floor(H * 0.55));

    let tapCount = random(2, 10);
    for (let i = 0; i < tapCount; i++) {
        let driftX = (random(0, 1) === 0 ? 1 : -1) * random(3, 9);
        let driftY = (random(0, 1) === 0 ? 1 : -1) * random(3, 9);
        curX = Math.max(Math.floor(W * 0.30), Math.min(Math.floor(W * 0.56), curX + driftX));
        curY = Math.max(Math.floor(H * 0.36), Math.min(Math.floor(H * 0.58), curY + driftY));

        press(curX, curY, random(35, 68));
        if (i > 4 && random(1, 10) <= 3) {
            sleep(random(160, 220));
        } else {
            sleep(random(75, 140));
        }
    }
    sleep(random(1200, 2500));
}

// ==================== 5. 房间对象构建、通配符匹配与真名嗅探 ====================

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
    if (mode === "dynamic") {
        // 动态模式下初始队列为空，由脚本在直播间和关注列表中自动发现抽鱼竿的直播间加入
        return [];
    }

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
    let cleanKey = rawTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "").slice(0, 5);
    if (cleanKey.length >= 2) {
        tempSkipBlacklist[cleanKey] = Date.now() + minutes * 60 * 1000;
        writeLog("暂跳过[" + cleanKey + "] " + minutes + "分钟");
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
 * 实时嗅探左上角真实直播间名称 (X: 10%~54% W, Y: 3.5%~9.5% H)
 * 过滤掉第2行的“抖音旗舰/店铺好评/口碑分/服务保障”等副标题干扰
 */
function sniffCurrentRoom(W, H, activeRooms) {
    for (let i = 0; i < activeRooms.length; i++) {
        let r = activeRooms[i];
        let coreWord = r.matchKey.replace(/\*/g, "").trim();
        if (!coreWord) continue;
        let node = textContains(coreWord).boundsInside(0, 0, Math.floor(W * 0.62), Math.floor(H * 0.10)).findOne(150) ||
                   descContains(coreWord).boundsInside(0, 0, Math.floor(W * 0.62), Math.floor(H * 0.10)).findOne(150);
        if (node) {
            return { matchedIdx: i, displayTitle: r.name, rawCleanTitle: r.name };
        }
    }

    let roiL = Math.floor(W * 0.11);
    let roiT = Math.floor(H * 0.038);
    let roiW = Math.floor(W * 0.43);
    let roiH = Math.floor(H * 0.042);

    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let titleParts = [];
    for (let i = 0; i < res.length; i++) {
        let t = res[i].text;
        if (t.indexOf("抖音旗舰") !== -1 || t.indexOf("口碑") !== -1 || t.indexOf("好评") !== -1 || t.indexOf("服务保障") !== -1) {
            continue;
        }
        titleParts.push(t);
    }
    let combinedTitle = titleParts.join("").replace(/\s+/g, "");

    for (let i = 0; i < activeRooms.length; i++) {
        if (isWildcardMatch(combinedTitle, activeRooms[i].matchKey)) {
            return { matchedIdx: i, displayTitle: activeRooms[i].name, rawCleanTitle: combinedTitle };
        }
    }

    let cleanName = combinedTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    let shortDisplay = cleanName ? (cleanName.length > 8 ? cleanName.slice(0, 8) + ".." : cleanName) : "未知直播间";
    return { matchedIdx: -1, displayTitle: shortDisplay, rawCleanTitle: cleanName };
}

// ==================== 6. 双模式主调度引擎 ====================

function runPatrolEngine() {
    let W = device.width;
    let H = device.height;
    let isDynamicMode = (storage.get("patrolMode", "fixed") === "dynamic");
    let targetMaxN = isDynamicMode ? storage.get("dynamicMaxN", 6) : 6;
    let activeRooms = initActiveRoomsByMode();
    let curIdx = 0;
    let curSniffedTitle = activeRooms.length > 0 ? activeRooms[0].name : "待探测";

    const MIN_STAY_MS = 20000;
    const SWITCH_COOLDOWN_MS = 22000;
    let lastSwitchAt = 0;
    let lastFoundBagGlobalAt = Date.now();

    // 若启动时处于“正在直播”列表页且在动态模式，直接开始第1次寻房
    if (!textContains("正在直播").findOne(300)) {
        waitRoomReadyFaster(curSniffedTitle, activeRooms, W, H, 10);
    }

    while (true) {
        let maxIdleMs = storage.get("maxIdleMin", 15) * 60 * 1000;
        if (Date.now() - lastFoundBagGlobalAt > maxIdleMs) {
            writeLog("连续 " + storage.get("maxIdleMin", 15) + " 分钟无鱼竿福袋，自动回桌面");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "超时回桌面");
            if (storage.get("autoHome", true)) {
                home();
                device.cancelKeepingAwake();
            }
            break;
        }

        // 如果当前停留在“正在直播”列表页，立即选一个房间进入（或探测新房）
        if (textContains("正在直播").findOne(300)) {
            if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
                updateRightSideFloaty("正在直播列表", activeRooms, "搜寻新鱼竿房(" + activeRooms.length + "/" + targetMaxN + ")");
                enterUnexploredRoomFromList(activeRooms, W, H);
                waitRoomReadyFaster("探测新直播间", activeRooms, W, H, 10);
            } else if (activeRooms.length > 0) {
                let bestIdx = pickBestRoomByCountdown(activeRooms, -1);
                let targetIdx = bestIdx !== -1 ? bestIdx : 0;
                switchByCloseToLiveList(activeRooms[targetIdx], activeRooms, W, H);
                curIdx = targetIdx;
                activeRooms[curIdx].lastEnterAt = Date.now();
                waitRoomReadyFaster(activeRooms[curIdx].name, activeRooms, W, H, 11);
            }
        }

        // 1. 嗅探当前直播间真实标题
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        curSniffedTitle = sniff.displayTitle;

        // 2. 【动态模式专属】若当前直播间还不在队列中，且队列未满 targetMaxN，现场探测是否为鱼竿直播间
        if (isDynamicMode && sniff.matchedIdx === -1) {
            if (activeRooms.length < targetMaxN) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, "探测是否有鱼竿福袋");
                let probeRes = probeNewRoomForRod(W, H, sniff, activeRooms);
                if (probeRes.addedIdx !== -1) {
                    lastFoundBagGlobalAt = Date.now();
                    curIdx = probeRes.addedIdx;
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    refreshStatUI();
                } else {
                    // 该直播间无福袋或非鱼竿，已加入临时黑名单，立即去下一个房间
                    moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
                    continue;
                }
            } else {
                // 队列已满 N 个，切回队列中最快开奖的房间
                moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
                continue;
            }
        } else if (sniff.matchedIdx !== -1) {
            curIdx = sniff.matchedIdx;
        }

        if (activeRooms.length === 0) {
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
            continue;
        }

        let curRoom = activeRooms[curIdx] || activeRooms[0];

        // 3. 清理可能弹出的“未中奖/我知道了”或中奖弹窗
        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            updateRightSideFloaty(curSniffedTitle, activeRooms, "开奖已清理");
            sleep(random(4000, 6500));
        }

        // 4. 检测当前直播间是否下播
        if (checkIsStreamClosed()) {
            writeLog(curRoom.name + " 已下播");
            if (isDynamicMode) {
                // 动态模式下直接移除已下播房间，空出名额寻找新鱼竿房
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

        // 5. 扫描左上角福袋（横向 0~55% W，覆盖蓝框位置）
        updateRightSideFloaty(curSniffedTitle, activeRooms, "扫描左上福袋");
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
                updateRightSideFloaty(curSniffedTitle, activeRooms, inLastMinuteWindow ? "压哨点福袋" : "点开看鱼竿");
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

        // 6. 调度决策：压哨锁房 / 拓新凑满N个 / 谁快抽守谁
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;
        let switchEnabled = storage.get("switchRoom", true);

        // 6.1 若当前房间已完成压哨报名，或距离压哨报名只剩不到 25 秒（即总倒计时 < 80s）：锁房守候！
        if (curRoom.isLive && !curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= curRoom.targetJoinSec + 25)) {
            humanBurstLike();
            let waitMs = (remSec <= curRoom.targetJoinSec + 10) ? random(3000, 5000) : random(7500, 10500);
            let modeStr = curRoom.isJoined ? ("已报名等开奖:" + remSec + "s") : ("守候压哨:" + remSec + "s");
            updateRightSideFloaty(curSniffedTitle, activeRooms, modeStr);
            sleep(waitMs);
            continue;
        }

        // 6.2 动态模式下：若当前福袋非鱼竿，或连续 3 次无福袋，将该房间移出队列以便换新血
        if (isDynamicMode && (curRoom.isBadPrize || curRoom.noBagPolls >= 3)) {
            writeLog("移出非鱼竿/无福袋房间: " + curRoom.name);
            addTempBlacklist(curRoom.name, 15);
            activeRooms.splice(curIdx, 1);
            curIdx = 0;
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.3 动态模式下：若队列还没凑满 N 个，且当前房间倒计时还很充裕（> 95s），且没有其他房间快开奖 -> 继续去发现新鱼竿房间！
        if (isDynamicMode && switchEnabled && activeRooms.length < targetMaxN && remSec > 95 && !hasUrgentRoomInQueue(activeRooms)) {
            writeLog("当前鱼竿房时间充裕(" + remSec + "s)，继续搜寻凑满 " + targetMaxN + " 个");
            discoverNextCandidateRoom(activeRooms, W, H);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.4 常规多房间切换（比对队列里谁更快开奖）
        let stayTime = now - curRoom.lastEnterAt;
        let cooldownOk = (now - lastSwitchAt >= SWITCH_COOLDOWN_MS);

        if (curRoom.isBadPrize || curRoom.noBagPolls >= 3 || (remSec > curRoom.targetJoinSec + 30 && stayTime >= MIN_STAY_MS)) {
            if (curRoom.noBagPolls >= 3) curRoom.noBagPolls = 0;

            let bestNextIdx = pickBestRoomByCountdown(activeRooms, curIdx);
            if (switchEnabled && bestNextIdx !== -1 && (curRoom.isBadPrize || cooldownOk)) {
                writeLog("切换至更优直播间 -> " + activeRooms[bestNextIdx].name);
                updateRightSideFloaty(curSniffedTitle, activeRooms, "切往:" + activeRooms[bestNextIdx].name);
                if (switchRoomDispatcher(activeRooms[bestNextIdx], activeRooms, W, H)) {
                    curIdx = bestNextIdx;
                    lastSwitchAt = Date.now();
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyFaster(activeRooms[curIdx].name, activeRooms, W, H, 12);
                    continue;
                }
            } else if (!switchEnabled && curRoom.noBagPolls === 0 && remSec === 0) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, "上下滑刷新福袋");
                refreshCurrentRoom(curRoom, activeRooms, W, H);
                continue;
            }
        }

        // 7. 停留期间执行高频拟人连击点赞 (2~10下)
        humanBurstLike();

        // 8. 8~12 秒随机轮询间隔
        let pollMs = random(8000, 12000);
        updateRightSideFloaty(curSniffedTitle, activeRooms, Math.round(pollMs / 1000) + "s后轮询");
        sleep(pollMs);
    }
}

// ==================== 7. 动态发现模式：现场探测与自动入列 ====================

/**
 * 在一个未知的新直播间里探测是否有鱼竿福袋：
 * 若有鱼竿福袋，自动提取左上角店名加入 activeRooms 队列并返回索引；否则拉黑返回 -1
 */
function probeNewRoomForRod(W, H, sniffInfo, activeRooms) {
    let rawTitle = sniffInfo.rawCleanTitle || "";
    if (isInTempBlacklist(rawTitle)) {
        return { addedIdx: -1 };
    }

    let topBag = findTopLeftFudai(W, H);
    if (!topBag) {
        // 再给 4 秒二次确认机会
        sleep(4000);
        topBag = findTopLeftFudai(W, H);
    }

    if (!topBag) {
        addTempBlacklist(rawTitle, 12);
        return { addedIdx: -1 };
    }

    // 点开福袋查看奖品是否为鱼竿
    safeClick(topBag.x, topBag.y, 6);

    let popTop = Math.floor(H * 0.48);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.48));
    if (!res || res.length === 0) {
        addTempBlacklist(rawTitle, 10);
        return { addedIdx: -1 };
    }

    let timeReg = /(\d{2})\s*[:：]\s*(\d{2})/;
    let prizeAreaText = "";
    let fullText = "";
    let parsedSec = topBag.remainSec || 0;

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        let absY = res[i].bounds.centerY() + popTop;
        fullText += txt + " ";
        if (absY >= H * 0.56 && absY <= H * 0.76) {
            prizeAreaText += txt + " ";
        }
        let m = txt.match(timeReg);
        if (m) {
            parsedSec = parseInt(m[1]) * 60 + parseInt(m[2]);
        }
    }

    // 检查奖品是否为鱼竿
    if (storage.get("onlyRod", true) && !checkIsTargetFishingRod(prizeAreaText)) {
        writeLog("发现福袋但非鱼竿[" + prizeAreaText.trim().slice(0, 10) + "]，跳过");
        safeClick(W * 0.5, H * 0.25, 12);
        addTempBlacklist(rawTitle, 20);
        return { addedIdx: -1 };
    }

    // 确认是鱼竿福袋！自动提取店名并构建特征词加入队列
    let roomName = rawTitle ? rawTitle.slice(0, 8) : ("鱼竿直播" + (activeRooms.length + 1));
    let keyPrefix = rawTitle ? rawTitle.slice(0, 4) : roomName;
    let newRoom = createRoomEntry(activeRooms.length, roomName, keyPrefix + "*");
    if (parsedSec > 0) {
        newRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
    }
    newRoom.inspectedBagId = computeBagId(newRoom.name, newRoom.currentBagEndAt);

    activeRooms.push(newRoom);
    let newIdx = activeRooms.length - 1;
    writeLog("🎯 自动纳入鱼竿直播间[" + (newIdx + 1) + "]: " + roomName);

    // 若剩余时间已经处于 45~60s 压哨窗口，直接顺手完成报名；否则收起弹窗
    if (parsedSec > 0 && parsedSec <= newRoom.targetJoinSec) {
        inspectAndJoinInsidePopup(W, H, newRoom);
    } else {
        safeClick(W * 0.5, H * 0.25, 12);
    }

    return { addedIdx: newIdx };
}

function hasUrgentRoomInQueue(activeRooms) {
    let now = Date.now();
    for (let i = 0; i < activeRooms.length; i++) {
        let r = activeRooms[i];
        if (!r.isLive || r.isBadPrize) continue;
        let rem = (r.currentBagEndAt - now) / 1000;
        if (rem > 5 && rem <= r.targetJoinSec + 30) return true;
    }
    return false;
}

function moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, curIdx, W, H) {
    if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
        discoverNextCandidateRoom(activeRooms, W, H);
        return;
    }
    if (activeRooms.length > 0) {
        let nextIdx = pickBestRoomByCountdown(activeRooms, curIdx);
        if (nextIdx === -1) nextIdx = 0;
        if (switchRoomDispatcher(activeRooms[nextIdx], activeRooms, W, H)) {
            activeRooms[nextIdx].lastEnterAt = Date.now();
            waitRoomReadyFaster(activeRooms[nextIdx].name, activeRooms, W, H, 11);
        }
    } else {
        discoverNextCandidateRoom(activeRooms, W, H);
    }
}

function discoverNextCandidateRoom(activeRooms, W, H) {
    let method = storage.get("switchMethod", "list");
    if (method === "swipe") {
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(320, 480));
        waitRoomReadyFaster("滑动探测新房", activeRooms, W, H, 9);
    } else {
        enterUnexploredRoomFromList(activeRooms, W, H);
        waitRoomReadyFaster("列表探测新房", activeRooms, W, H, 10);
    }
}

/**
 * 退回“正在直播”关注列表，自动寻找尚未加入 activeRooms 且不在临时黑名单中的新直播间卡片进入
 */
function enterUnexploredRoomFromList(activeRooms, W, H) {
    if (!textContains("正在直播").findOne(300)) {
        safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
        sleep(random(1200, 2000));
    }
    if (!textContains("正在直播").findOne(600) && !textContains("直播中").findOne(600)) {
        back();
        sleep(random(1500, 2200));
    }

    for (let page = 0; page < 3; page++) {
        let listTop = Math.floor(H * 0.16);
        let res = recognizeRegion(0, listTop, W, Math.floor(H * 0.74));

        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text;
            // 筛选出类似店名的文本（含店/旗舰/专卖/专营/钓/渔/官方，且排除“卖货/直播中/正在直播”）
            if (txt.length < 3 || txt.indexOf("正在直播") !== -1 || txt.indexOf("直播中") !== -1 || txt.indexOf("卖货") !== -1) {
                continue;
            }
            let looksLikeShop = (txt.indexOf("店") !== -1 || txt.indexOf("旗舰") !== -1 || txt.indexOf("专卖") !== -1 ||
                                 txt.indexOf("钓") !== -1 || txt.indexOf("渔") !== -1 || txt.indexOf("汉鼎") !== -1 ||
                                 txt.indexOf("沃鼎") !== -1 || txt.indexOf("光威") !== -1 || txt.indexOf("富源") !== -1);
            if (!looksLikeShop) continue;

            // 检查是否已在当前 activeRooms 队列中
            let alreadyInQueue = false;
            for (let k = 0; k < activeRooms.length; k++) {
                if (isWildcardMatch(txt, activeRooms[k].matchKey)) {
                    alreadyInQueue = true;
                    break;
                }
            }
            if (alreadyInQueue || isInTempBlacklist(txt)) continue;

            // 找到未探测过的新店铺卡片，点击其上方封面进入
            let tx = res[i].bounds.centerX();
            let ty = res[i].bounds.centerY() + listTop - 65;
            writeLog("列表发现候选直播间: " + txt.slice(0, 8));
            safeClick(tx, ty, 12);
            return true;
        }

        // 当前屏全部探测过，向上滑动翻看下一排关注直播间
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.78), Math.floor(W * 0.5), Math.floor(H * 0.28), random(360, 500));
        sleep(random(1300, 2000));
    }
    return false;
}

// ==================== 8. 通用辅助函数（与 v5.0 保持一致并加固） ====================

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
        if (r.currentBagEndAt <= now && (now - r.lastEnterAt > 40000)) {
            return idx;
        }
    }
    return -1;
}

function findTopLeftFudai(W, H) {
    let timeReg = /(\d{2})\s*[:：]\s*(\d{2})/;
    let roiL = 0;
    let roiT = Math.floor(H * 0.09);
    let roiW = Math.floor(W * 0.55);
    let roiH = Math.floor(H * 0.13);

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

    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let statusFallback = null;

    for (let i = 0; i < res.length; i++) {
        let item = res[i];
        let t = item.text;
        let m = t.match(timeReg);
        if (m) {
            let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
            if (sec > 3) {
                return {
                    x: item.bounds.centerX(),
                    y: item.bounds.centerY() + roiT - 20,
                    remainSec: sec,
                    tag: "TIMER"
                };
            }
        }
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

    if (fullPopupText.indexOf("任务已完成") !== -1 || fullPopupText.indexOf("请勿离开直播间") !== -1 || fullPopupText.indexOf("失去抽奖资格") !== -1) {
        if (!curRoom.isJoined) {
            curRoom.isJoined = true;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("弹窗核实已报名 [" + curRoom.name + "]，统计+1");
        }
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    if (storage.get("onlyRod", true) && (fullPopupText.indexOf("福袋") !== -1 || fullPopupText.indexOf("参考价值") !== -1 || fullPopupText.indexOf("免费购") !== -1)) {
        if (!checkIsTargetFishingRod(prizeAreaText)) {
            curRoom.isBadPrize = true;
            writeLog("过滤非鱼竿福袋 [" + prizeAreaText.trim().slice(0, 12) + "]");
            safeClick(W * 0.5, H * 0.25, 12);
            return;
        } else {
            curRoom.isBadPrize = false;
        }
    }

    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;

    if (remainSec > curRoom.targetJoinSec) {
        writeLog("剩余 " + remainSec + "s (将在 " + curRoom.targetJoinSec + "s 压哨报名)，先收起弹窗");
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("一键发表评论") !== -1 || txt.indexOf("发表评论") !== -1 || txt.indexOf("一键发评论") !== -1 || txt.indexOf("参与福袋") !== -1) {
            let btnX = res[i].bounds.centerX();
            let btnY = res[i].bounds.centerY() + popTop;
            writeLog("压哨时间到(" + remainSec + "s)，点击: " + txt);
            safeClick(btnX, btnY, 12);

            handlePossibleSecondaryPrompt(W, H);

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
                        writeLog("⚠️ 二次核验未见完成标志，下一轮将重试");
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

    safeClick(W * 0.5, H * 0.25, 12);
}

function checkIsTargetFishingRod(prizeText) {
    if (!prizeText) return true;
    let whiteArr = storage.get("prizeWhiteWords", "钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿").split(/[,，]/).map(s => s.trim()).filter(s => s);
    let blackArr = storage.get("prizeBlackWords", "竿包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞").split(/[,，]/).map(s => s.trim()).filter(s => s);

    let cleaned = prizeText;
    for (let i = 0; i < blackArr.length; i++) {
        cleaned = cleaned.split(blackArr[i]).join("");
    }
    for (let i = 0; i < whiteArr.length; i++) {
        if (cleaned.indexOf(whiteArr[i]) !== -1) return true;
    }
    return false;
}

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

function checkAndClearResultPopup(W, H, curRoom) {
    let offsetY = Math.floor(H * 0.35);
    let res = recognizeRegion(0, offsetY, W, Math.floor(H * 0.50));
    if (!res || res.length === 0) return "NONE";

    let fullText = res.map(r => r.text).join(" ");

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

function waitRoomReadyFaster(titleStr, activeRooms, W, H, maxWaitSec) {
    let start = Date.now();
    while ((Date.now() - start) < maxWaitSec * 1000) {
        let sec = Math.round((Date.now() - start) / 1000);
        updateRightSideFloaty(titleStr, activeRooms, "等福袋加载(" + sec + "s)");
        let bag = findTopLeftFudai(W, H);
        if (bag) return bag;
        sleep(1300);
    }
    return null;
}

function refreshCurrentRoom(curRoom, activeRooms, W, H) {
    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    swipe(sx, Math.floor(H * 0.76), ex, Math.floor(H * 0.22), random(320, 480));
    sleep(random(2500, 3800));
    swipe(ex, Math.floor(H * 0.24), sx, Math.floor(H * 0.78), random(320, 480));
    waitRoomReadyFaster(curRoom.name, activeRooms, W, H, 12);
}

function switchRoomDispatcher(targetRoom, activeRooms, W, H) {
    let method = storage.get("switchMethod", "list");
    if (method === "swipe") {
        if (switchBySwipeUpDown(targetRoom, activeRooms, W, H)) {
            return true;
        }
        writeLog("滑动未找到目标房，使用关注列表兜底");
    }
    return switchByCloseToLiveList(targetRoom, activeRooms, W, H);
}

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

    for (let page = 0; page < 3; page++) {
        let cardNode = textContains(coreKey).boundsInside(0, Math.floor(H * 0.16), W, Math.floor(H * 0.92)).findOne(500) ||
                       descContains(coreKey).boundsInside(0, Math.floor(H * 0.16), W, Math.floor(H * 0.92)).findOne(500);
        if (cardNode) {
            let b = cardNode.bounds();
            safeClick(b.centerX(), b.centerY() - 75, 12);
            sleep(random(1500, 2200));
            targetRoom.failEnterCount = 0;
            return true;
        }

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

        swipe(Math.floor(W * 0.5), Math.floor(H * 0.76), Math.floor(W * 0.5), Math.floor(H * 0.28), random(350, 500));
        sleep(random(1200, 1800));
    }

    targetRoom.failEnterCount += 1;
    return false;
}

function switchBySwipeUpDown(targetRoom, activeRooms, W, H) {
    let maxSwipes = storage.get("maxSwipeCount", 5);
    for (let step = 1; step <= maxSwipes; step++) {
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(320, 480));
        sleep(random(2200, 3200));

        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.matchedIdx !== -1 && activeRooms[sniff.matchedIdx].name === targetRoom.name) {
            targetRoom.failEnterCount = 0;
            return true;
        }
    }
    return false;
}