"ui";

/**
 * 抖音鱼竿/通用多直播间福袋助手 v7.0
 * (完整6.0详细设置界面 + 严格品牌防误入匹配 + 紧凑右侧浮窗 + 跨区换位拟人点赞终极版)
 *
 * 本版核心修复与升级：
 * 1. [恢复6.0完整详细设置界面] 保留奖品必含词、排除词、切房方式、滑动次数、压哨区间等全部手动设置项，方便随时改抢其他商品。
 * 2. [彻底根除“只匹配官方误入其他店”Bug]
 *    - 升级独立存储空间 v7，并内置“旧缓存自动纠偏器”（自动将旧的“官方*”升级为“汉鼎*官方*”）；
 *    - 废除单字模糊匹配，强制执行“品牌前缀 + 区分词”多词联合校验（如必须同时含“汉鼎”与“官方”，且自动排斥“户外”）；
 *    - 关注列表找房支持自动向下滑屏最多 4 屏，第一屏没看到目标绝不乱点其他店。
 * 3. [模式A全自动读取直播间名] 自动识别直播间左上角真实店名（剔除口碑分/销量等杂音），自动建池并显示在右侧悬浮窗。
 * 4. [紧凑型右侧悬浮窗] 位于屏幕右侧中间偏上，一行一个直播间，紧凑不挡视线，未启用槽位自动隐藏。
 * 5. [分组跨区拟人点赞] 每一组连点(2~10下)内部位置相近(±3~8px微抖)；不同组之间强制大跨度换位(距离≥140px)，更贴合真人习惯。
 * 6. [左上角福袋双层精准识别] 收紧纵向抗干扰窄带并支持左/中分区OCR，解决“99元起”等巨型背景字吃掉福袋倒计时的问题。
 */

let storage = storages.create("fishing_rod_fudai_v7");

// 默认预设的 6 个固定直播间（强制带品牌前缀）
const DEFAULT_FIXED_ROOMS = [
    { enabled: true,  name: "汉鼎官方旗舰店", matchKey: "汉鼎*官方*" },
    { enabled: true,  name: "汉鼎户外旗舰店", matchKey: "汉鼎*户外*" },
    { enabled: false, name: "沃鼎官方旗舰店", matchKey: "沃鼎*官方*" },
    { enabled: false, name: "光威鑫东专卖店", matchKey: "光威*" },
    { enabled: false, name: "富源百川官方店", matchKey: "富源*百川*" },
    { enabled: false, name: "美人鱼官方旗舰", matchKey: "美人鱼*官方*" }
];

// 自动纠偏函数：防止旧缓存或手动简写只填了“官方*”导致误入美人鱼/光威等其他官方店
function sanitizeMatchKey(roomName, rawKey) {
    let nameStr = String(roomName || "").trim();
    let keyStr = String(rawKey || "").trim();
    if (!keyStr) return nameStr.slice(0, 4) + "*";

    // 如果匹配词只写了“官方*”、“官方”、“旗舰店*”等通用词，自动补上店名前2个字作为品牌约束
    let genericOnly = keyStr.replace(/\*/g, "").trim();
    if (genericOnly === "官方" || genericOnly === "户外" || genericOnly === "旗舰" || genericOnly === "旗舰店" || genericOnly === "专卖店") {
        let brandPrefix = nameStr.slice(0, 2);
        if (brandPrefix && keyStr.indexOf(brandPrefix) === -1) {
            return brandPrefix + "*" + genericOnly + "*";
        }
    }
    return keyStr;
}

function getFixedRoomCfg(idx) {
    let saved = storage.get("fixed_room_" + idx, null);
    if (!saved) return DEFAULT_FIXED_ROOMS[idx];
    saved.matchKey = sanitizeMatchKey(saved.name, saved.matchKey);
    return saved;
}

// ==================== 1. UI 可视化详细配置界面 (6.0完整版) ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音多直播间福袋助手 v7.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

            {/* 一、巡查模式选择：动态发现N个 vs 指定1~6个 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、选择巡查模式" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="patrolModeGroup" orientation="vertical">
                        <radio id="modeDynamic" text="模式A：全自动巡查模式 (自动读取直播间名，找目标福袋凑满N个)" checked="{{storage.get('patrolMode', 'fixed') === 'dynamic'}}" textSize="12sp"/>
                        <radio id="modeFixed" text="模式B：指定名单模式 (严格按下方勾选的1~6个直播间巡查)" checked="{{storage.get('patrolMode', 'fixed') === 'fixed'}}" textSize="12sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical" bg="#EEF6FF" padding="6 4" marginTop="4">
                        <text text="【模式A设置】自动巡查目标直播间数量：" textSize="12sp" textColor="#0055AA"/>
                        <input id="dynamicMaxN" inputType="number" text="{{storage.get('dynamicMaxN', '6')}}" w="45dp" textSize="13sp" gravity="center"/>
                        <text text="个" textSize="12sp" textColor="#0055AA"/>
                    </horizontal>

                    <horizontal gravity="center_vertical" marginTop="6">
                        <text text="【模式B设置】指定直播间列表 (匹配词用 * 分隔品牌与特征)：" textSize="11sp" textColor="#666666" w="0dp" layout_weight="1"/>
                        <button id="restoreDefaultRoomsBtn" text="恢复默认词" style="Widget.AppCompat.Button.Borderless" w="auto" h="30dp" textSize="11sp"/>
                    </horizontal>

                    <horizontal bg="#EEEEEE" padding="4 2">
                        <text text="启用" w="40dp" textSize="11sp" textColor="#666666"/>
                        <text text="浮窗显示名称" w="0dp" layout_weight="1.25" textSize="11sp" textColor="#666666"/>
                        <text text="画面匹配词(必带品牌)" w="0dp" layout_weight="1.05" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <checkbox id="chk0" checked="{{getFixedRoomCfg(0).enabled}}" w="40dp"/>
                        <input id="name0" text="{{getFixedRoomCfg(0).name}}" w="0dp" layout_weight="1.25" textSize="12sp" singleLine="true"/>
                        <input id="key0" text="{{getFixedRoomCfg(0).matchKey}}" w="0dp" layout_weight="1.05" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk1" checked="{{getFixedRoomCfg(1).enabled}}" w="40dp"/>
                        <input id="name1" text="{{getFixedRoomCfg(1).name}}" w="0dp" layout_weight="1.25" textSize="12sp" singleLine="true"/>
                        <input id="key1" text="{{getFixedRoomCfg(1).matchKey}}" w="0dp" layout_weight="1.05" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk2" checked="{{getFixedRoomCfg(2).enabled}}" w="40dp"/>
                        <input id="name2" text="{{getFixedRoomCfg(2).name}}" w="0dp" layout_weight="1.25" textSize="12sp" singleLine="true"/>
                        <input id="key2" text="{{getFixedRoomCfg(2).matchKey}}" w="0dp" layout_weight="1.05" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk3" checked="{{getFixedRoomCfg(3).enabled}}" w="40dp"/>
                        <input id="name3" text="{{getFixedRoomCfg(3).name}}" w="0dp" layout_weight="1.25" textSize="12sp" singleLine="true"/>
                        <input id="key3" text="{{getFixedRoomCfg(3).matchKey}}" w="0dp" layout_weight="1.05" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk4" checked="{{getFixedRoomCfg(4).enabled}}" w="40dp"/>
                        <input id="name4" text="{{getFixedRoomCfg(4).name}}" w="0dp" layout_weight="1.25" textSize="12sp" singleLine="true"/>
                        <input id="key4" text="{{getFixedRoomCfg(4).matchKey}}" w="0dp" layout_weight="1.05" textSize="12sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <checkbox id="chk5" checked="{{getFixedRoomCfg(5).enabled}}" w="40dp"/>
                        <input id="name5" text="{{getFixedRoomCfg(5).name}}" w="0dp" layout_weight="1.25" textSize="12sp" singleLine="true"/>
                        <input id="key5" text="{{getFixedRoomCfg(5).matchKey}}" w="0dp" layout_weight="1.05" textSize="12sp" singleLine="true"/>
                    </horizontal>
                </vertical>
            </card>

            {/* 二、压哨报名、奖品过滤与切房设置 (完整保留，方便以后改抢其他物品) */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、压哨报名、奖品关键词过滤与切房方式" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    
                    <horizontal gravity="center_vertical">
                        <text text="压哨报名区间：" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '45')}}" w="45dp" textSize="12sp"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '60')}}" w="45dp" textSize="12sp"/>
                        <text text="秒随机报名" textSize="12sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="onlyTargetPrizeToggle" text="开启奖品名称过滤 (点开福袋检测含必含词才算时间)" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp" margin="0 2"/>
                    <horizontal gravity="center_vertical">
                        <text text="奖品必含词：" textSize="12sp" w="85dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', '钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除干扰词：" textSize="12sp" w="85dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', '竿包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>

                    <Switch id="reopenVerifyToggle" text="报名后再次点开福袋确认“任务已完成”(防假报名)" checked="{{storage.get('reopenVerify', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="switchRoomToggle" text="开启多直播间智能切换 (谁快开奖就守谁)" checked="{{storage.get('switchRoom', true)}}" textSize="12sp" margin="0 2"/>

                    <text text="切换直播间与寻找新直播间方式：" textSize="12sp" textColor="#444444" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="vertical">
                        <radio id="methodCloseList" text="方式1：点右上角X从关注“正在直播”列表进 (推荐，最稳)" checked="{{storage.get('switchMethod', 'list') === 'list'}}" textSize="12sp"/>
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
                    <Switch id="randomLikeToggle" text="偶尔随机连点 2~10 下点赞 (同组相近，不同组大跨度换位)" checked="{{storage.get('randomLike', true)}}" textSize="12sp"/>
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

// ==================== 2. 全局状态、UI事件与资源安全回收 ====================
let workThread = null;
let floatWindow = null;
let ocrEngine = null;
let tempSkipBlacklist = {};

// 记录上一组点赞的基准坐标与分区，确保“不同组之间位置差别大，同组内部位置相近”
let lastBurstBaseX = -1;
let lastBurstBaseY = -1;
let lastBurstZoneIdx = -1;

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

// 一键恢复默认品牌匹配词按钮
ui.restoreDefaultRoomsBtn.on("click", () => {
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
    toast("已恢复带品牌前缀的默认匹配词");
});

ui.resetStatBtn.on("click", () => {
    storage.put("joinCount", 0);
    storage.put("winCount", 0);
    tempSkipBlacklist = {};
    refreshStatUI();
    writeLog("统计数据与临时跳过记录已清零");
    toast("统计数据与临时缓存已清零");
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
        let rName = nameIds[i].text().trim() || ("直播间" + (i + 1));
        let rKey = sanitizeMatchKey(rName, keyIds[i].text().trim());
        // 同步回写纠偏后的匹配词到输入框，让用户直观看到
        ui.run(() => { keyIds[i].setText(rKey); });
        storage.put("fixed_room_" + i, {
            enabled: chkIds[i].isChecked(),
            name: rName,
            matchKey: rKey
        });
    }

    let minS = parseInt(ui.joinMinSec.text().trim()) || 45;
    let maxS = parseInt(ui.joinMaxSec.text().trim()) || 60;
    if (minS > maxS) { let tmp = minS; minS = maxS; maxS = tmp; }

    storage.put("joinMinSec", minS);
    storage.put("joinMaxSec", maxS);
    storage.put("onlyTargetPrize", ui.onlyTargetPrizeToggle.isChecked());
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
            initCompactRightFloaty();
            toast("启动成功！请切换到抖音");
            sleep(1800);
            runPatrolEngine();
        } catch (err) {
            writeLog("运行异常终止: " + err);
        } finally {
            cleanupResources();
        }
    });
});

// ==================== 3. 紧凑型右侧中间偏上动态悬浮窗 ====================

function initCompactRightFloaty() {
    floatWindow = floaty.rawWindow(
        <frame bg="#CC000000" padding="5 4" cornerRadius="5dp">
            <vertical w="136dp">
                <horizontal gravity="center_vertical">
                    <text text="当前:" textColor="#BBBBBB" textSize="9.5sp"/>
                    <text id="fwCurName" text="识别中..." textColor="#00FF7F" textSize="10sp" textStyle="bold" maxLines="1" ellipsize="end" marginLeft="2dp"/>
                </horizontal>
                <view bg="#33FFFFFF" h="1px" w="*" margin="0 2dp"/>
                <text id="fwRoomsList" text="初始化队列..." textColor="#FFFFFF" textSize="9.5sp" lineSpacingMultiplier="0.95"/>
                <view bg="#33FFFFFF" h="1px" w="*" margin="0 2dp"/>
                <text id="fwBottomStat" text="已抢:0次 | 待机" textColor="#FFD700" textSize="8.5sp" maxLines="1" ellipsize="end"/>
            </vertical>
        </frame>
    );
    // 放置在屏幕右侧、中间靠上 (X: 61% W, Y: 22% H)，紧凑不挡画面，且绝不干扰左上角标题与福袋识别
    floatWindow.setPosition(Math.floor(device.width * 0.61), Math.floor(device.height * 0.22));
    floatWindow.setTouchable(false);
}

function updateRightSideFloaty(curSniffedTitle, activeRooms, actionStatus) {
    if (!floatWindow) return;
    let now = Date.now();
    let lines = [];

    if (activeRooms.length === 0) {
        lines.push("正在搜寻目标直播间...");
    } else {
        // 严格按有效队列数量紧凑单行显示，未勾选/空的槽位自动不显示
        for (let i = 0; i < activeRooms.length; i++) {
            let r = activeRooms[i];
            let shortName = r.name.replace(/旗舰店|专卖店|专营店|官方店|官方/g, "");
            if (shortName.length < 2) shortName = r.name.slice(0, 4);
            else shortName = shortName.slice(0, 5);

            // 若是汉鼎两家店，保留“汉鼎官”与“汉鼎户”以示区分
            if (r.name.indexOf("汉鼎") !== -1 && r.name.indexOf("官方") !== -1) shortName = "汉鼎官方";
            if (r.name.indexOf("汉鼎") !== -1 && r.name.indexOf("户外") !== -1) shortName = "汉鼎户外";

            let timeTag = "无福袋";
            if (!r.isLive) {
                timeTag = "已下播";
            } else if (r.currentBagEndAt > now) {
                let rem = Math.max(0, Math.round((r.currentBagEndAt - now) / 1000));
                let mm = Math.floor(rem / 60);
                let ss = rem % 60;
                let fmt = (mm < 10 ? "0" + mm : mm) + ":" + (ss < 10 ? "0" + ss : ss);

                if (r.isJoined) {
                    timeTag = fmt + "(已报)";
                } else if (r.isBadPrize) {
                    timeTag = fmt + "(跳过)";
                } else {
                    timeTag = fmt + "(" + r.targetJoinSec + "s压)";
                }
            }
            lines.push((i + 1) + "." + shortName + " " + timeTag);
        }
    }

    let joinCount = storage.get("joinCount", 0);
    let listText = lines.join("\n");

    ui.run(() => {
        if (!floatWindow) return;
        floatWindow.fwCurName.setText(curSniffedTitle || "未知房间");
        floatWindow.fwRoomsList.setText(listText);
        floatWindow.fwBottomStat.setText("已抢:" + joinCount + "次 | " + (actionStatus || "监控中"));
    });
}

// ==================== 4. OCR 引擎与跨区换位拟人连击点赞 ====================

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

// 防风控随机偏移点击（±5~15像素随机偏移，1.5~3.5秒随机停顿，小图标可限幅防点歪）
function safeClick(x, y, customMaxOffset) {
    let maxOff = customMaxOffset || 12;
    let minOff = Math.min(5, maxOff);
    let ox = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let oy = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let tx = Math.max(10, Math.min(device.width - 10, Math.floor(x + ox)));
    let ty = Math.max(10, Math.min(device.height - 10, Math.floor(y + oy)));

    press(tx, ty, random(45, 95));
    sleep(random(1500, 3400));
}

/**
 * 升级版拟人连击点赞：
 * 1. 不同组之间位置差别大：将画面中央安全区划分为 5 个不同子区域，每次触发新一组点赞时强制切换到不同子区域，
 *    且要求新基准点与上一组基准点的直线距离 >= 140 像素；
 * 2. 同组内部位置相近：同一组连点 2~10 下时，每一击围绕该组基准点仅做 ±3~8 像素的微小手指抖动偏移，间隔 75~140ms。
 */
function humanBurstLike() {
    if (!storage.get("randomLike", true)) return;
    if (random(1, 100) > 65) return;

    let W = device.width;
    let H = device.height;

    // 定义中央安全区的 5 个不同子块（避开左侧商品挂件、右侧悬浮窗与底部弹幕）
    let zones = [
        { xMin: 0.32, xMax: 0.43, yMin: 0.36, yMax: 0.44 }, // 左上子区
        { xMin: 0.46, xMax: 0.57, yMin: 0.36, yMax: 0.44 }, // 右上子区
        { xMin: 0.38, xMax: 0.50, yMin: 0.45, yMax: 0.52 }, // 正中子区
        { xMin: 0.32, xMax: 0.43, yMin: 0.52, yMax: 0.60 }, // 左下子区
        { xMin: 0.46, xMax: 0.57, yMin: 0.52, yMax: 0.60 }  // 右下子区
    ];

    // 挑选一个与上一组不同的子区域，且确保与上一组基准点距离足够远 (≥140px)
    let baseX = 0;
    let baseY = 0;
    let chosenZone = -1;

    for (let attempt = 0; attempt < 8; attempt++) {
        let zIdx = random(0, zones.length - 1);
        if (zIdx === lastBurstZoneIdx && attempt < 5) continue;

        let z = zones[zIdx];
        let candX = random(Math.floor(W * z.xMin), Math.floor(W * z.xMax));
        let candY = random(Math.floor(H * z.yMin), Math.floor(H * z.yMax));

        if (lastBurstBaseX === -1) {
            baseX = candX;
            baseY = candY;
            chosenZone = zIdx;
            break;
        }

        let dist = Math.hypot(candX - lastBurstBaseX, candY - lastBurstBaseY);
        if (dist >= 140 || attempt === 7) {
            baseX = candX;
            baseY = candY;
            chosenZone = zIdx;
            break;
        }
    }

    lastBurstBaseX = baseX;
    lastBurstBaseY = baseY;
    lastBurstZoneIdx = chosenZone;

    // 同组内部连点 2~10 下，位置围绕 (baseX, baseY) 相近微抖 (±3~8px)
    let tapCount = random(2, 10);
    let curX = baseX;
    let curY = baseY;

    for (let i = 0; i < tapCount; i++) {
        let driftX = (random(0, 1) === 0 ? 1 : -1) * random(3, 8);
        let driftY = (random(0, 1) === 0 ? 1 : -1) * random(3, 8);
        // 限制同组漂移不偏离该组基准点超过 18 像素
        curX = Math.max(baseX - 18, Math.min(baseX + 18, curX + driftX));
        curY = Math.max(baseY - 18, Math.min(baseY + 18, curY + driftY));

        press(curX, curY, random(35, 68));
        if (i > 4 && random(1, 10) <= 3) {
            sleep(random(155, 210));
        } else {
            sleep(random(75, 138));
        }
    }
    sleep(random(1200, 2400));
}

// ==================== 5. 严格品牌多词匹配与模式A自动读取直播间名 ====================

/**
 * 严格房间匹配函数（彻底解决只匹配“官方”误进美人鱼/光威的问题）：
 * 1. 拆分 matchKey 中的所有非空词段，要求按顺序全部出现在文本中；
 * 2. 若用户对某房间只填了“官方”等通用词，自动提取 room.name 前2个字作为必含品牌前缀；
 * 3. 互斥保护：若目标房不含“户外”，则画面含“户外”时直接拒绝匹配。
 */
function isStrictRoomMatch(candidateText, roomObj) {
    if (!candidateText || !roomObj) return false;
    let cleanCand = String(candidateText).replace(/\s+/g, "");
    if (cleanCand.length < 2) return false;

    let effectiveKey = sanitizeMatchKey(roomObj.name, roomObj.matchKey);
    let parts = effectiveKey.split("*").map(s => s.trim()).filter(s => s.length > 0);
    if (parts.length === 0) return false;

    // 互斥保护：汉鼎官方 vs 汉鼎户外
    if (roomObj.name.indexOf("户外") === -1 && cleanCand.indexOf("户外") !== -1) {
        return false;
    }
    if (roomObj.name.indexOf("户外") !== -1 && cleanCand.indexOf("户外") === -1) {
        return false;
    }

    let searchPos = 0;
    for (let i = 0; i < parts.length; i++) {
        let token = parts[i];
        let foundIdx = cleanCand.indexOf(token, searchPos);
        if (foundIdx === -1) return false;
        searchPos = foundIdx + token.length;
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
        matchKey: sanitizeMatchKey(name, matchKey),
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
        // 模式A（全自动模式）：初始列表为空，进入直播间后自动读取左上角店名并加入队列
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
 * 实时读取左上角真实直播间名称 (模式A与模式B通用)：
 * 精确锁定头像右侧第一行店名区域 (X: 11%~52% W, Y: 3.6%~7.2% H)，
 * 自动剔除第二行的“抖音旗舰/销量/万人搜过/口碑分/好评”等副标题干扰。
 */
function sniffCurrentRoom(W, H, activeRooms) {
    let roiL = Math.floor(W * 0.11);
    let roiT = Math.floor(H * 0.036);
    let roiW = Math.floor(W * 0.42);
    let roiH = Math.floor(H * 0.040);

    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let titleParts = [];
    for (let i = 0; i < res.length; i++) {
        let t = res[i].text;
        // 剔除副标题常见干扰词
        if (t.indexOf("抖音旗舰") !== -1 || t.indexOf("销量") !== -1 || t.indexOf("搜过") !== -1 ||
            t.indexOf("口碑") !== -1 || t.indexOf("好评") !== -1 || t.indexOf("服务") !== -1 ||
            t.indexOf("隔日达") !== -1 || t.indexOf("总榜") !== -1) {
            continue;
        }
        titleParts.push(t);
    }
    let combinedTitle = titleParts.join("").replace(/\s+/g, "");

    // 若第一行窄带未读出字，使用无障碍节点在左上角 (0~60% W, 3%~9% H) 辅助读取
    if (combinedTitle.length < 2) {
        let nodes = className("android.widget.TextView").boundsInside(Math.floor(W * 0.10), Math.floor(H * 0.03), Math.floor(W * 0.60), Math.floor(H * 0.085)).find();
        for (let i = 0; i < nodes.length; i++) {
            let nt = (nodes[i].text() || "").trim();
            if (nt.length >= 3 && nt.indexOf("抖音旗舰") === -1 && nt.indexOf("销量") === -1 && nt.indexOf("口碑") === -1) {
                combinedTitle = nt;
                break;
            }
        }
    }

    // 严格核对是否匹配当前已激活队列中的某个直播间
    for (let i = 0; i < activeRooms.length; i++) {
        if (isStrictRoomMatch(combinedTitle, activeRooms[i])) {
            return { matchedIdx: i, displayTitle: activeRooms[i].name, rawCleanTitle: combinedTitle };
        }
    }

    let cleanName = combinedTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    let shortDisplay = cleanName ? (cleanName.length > 7 ? cleanName.slice(0, 7) + ".." : cleanName) : "未知直播间";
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

    const MIN_STAY_MS = 18000;
    const SWITCH_COOLDOWN_MS = 20000;
    let lastSwitchAt = 0;
    let lastFoundBagGlobalAt = Date.now();

    if (!textContains("正在直播").findOne(300)) {
        waitRoomReadyFaster(curSniffedTitle, activeRooms, W, H, 9);
    }

    while (true) {
        let maxIdleMs = storage.get("maxIdleMin", 15) * 60 * 1000;
        if (Date.now() - lastFoundBagGlobalAt > maxIdleMs) {
            writeLog("连续 " + storage.get("maxIdleMin", 15) + " 分钟无目标福袋，退回桌面");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "超时回桌面");
            if (storage.get("autoHome", true)) {
                home();
                device.cancelKeepingAwake();
            }
            break;
        }

        // 如果当前停留在“正在直播”关注列表页，立即选房进入
        if (textContains("正在直播").findOne(300)) {
            if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
                updateRightSideFloaty("正在直播列表", activeRooms, "搜寻新房(" + activeRooms.length + "/" + targetMaxN + ")");
                enterUnexploredRoomFromList(activeRooms, W, H);
                waitRoomReadyFaster("探测新房", activeRooms, W, H, 9);
            } else if (activeRooms.length > 0) {
                let bestIdx = pickBestRoomByCountdown(activeRooms, -1);
                let targetIdx = bestIdx !== -1 ? bestIdx : 0;
                if (switchByCloseToLiveList(activeRooms[targetIdx], activeRooms, W, H)) {
                    curIdx = targetIdx;
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyFaster(activeRooms[curIdx].name, activeRooms, W, H, 9);
                }
            }
        }

        // 1. 实时读取左上角真实直播间名称
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        curSniffedTitle = sniff.displayTitle;

        // 2. 处理未在队列中的直播间
        if (sniff.matchedIdx === -1) {
            if (isDynamicMode) {
                // 模式A：自动探测并读取直播间名称加入队列
                if (activeRooms.length < targetMaxN) {
                    updateRightSideFloaty(curSniffedTitle, activeRooms, "探测福袋奖品");
                    let probeRes = probeNewRoomForTargetPrize(W, H, sniff, activeRooms);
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
            } else {
                // 模式B（指定名单模式）：如果发现当前画面名字（如美人鱼）与任何勾选的直播间都不匹配，立即退出重找！
                if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2) {
                    writeLog("当前[" + sniff.rawCleanTitle + "]非指定房间，退出重找");
                    updateRightSideFloaty(curSniffedTitle, activeRooms, "非目标房退出");
                    let targetIdx = pickBestRoomByCountdown(activeRooms, -1);
                    if (targetIdx === -1) targetIdx = curIdx;
                    if (switchRoomDispatcher(activeRooms[targetIdx], activeRooms, W, H)) {
                        curIdx = targetIdx;
                        lastSwitchAt = Date.now();
                        activeRooms[curIdx].lastEnterAt = Date.now();
                        waitRoomReadyFaster(activeRooms[curIdx].name, activeRooms, W, H, 9);
                    }
                    continue;
                }
            }
        } else {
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
            sleep(random(4000, 6000));
        }

        // 4. 检测当前直播间是否下播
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

        // 5. 扫描左上角福袋（双层抗干扰识别，解决“99元起”大字背景漏检问题）
        updateRightSideFloaty(curSniffedTitle, activeRooms, "检测福袋中");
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
                updateRightSideFloaty(curSniffedTitle, activeRooms, inLastMinuteWindow ? "压哨点福袋" : "点开看奖品");
                safeClick(topBag.x, topBag.y, 6);
                inspectAndJoinInsidePopup(W, H, curRoom);
                refreshStatUI();
            }
        } else {
            // 倒计时记忆平滑：若本房间之前已记录有效倒计时且尚未到期，偶发一次OCR被特效挡住不清空倒计时
            if (curRoom.currentBagEndAt > Date.now() + 3000) {
                curRoom.noBagPolls = 0;
            } else {
                curRoom.noBagPolls += 1;
                resetRoomBagState(curRoom);
            }
        }

        // 6. 调度决策：压哨锁房 / 动态拓新 / 谁快开奖守谁
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;
        let switchEnabled = storage.get("switchRoom", true);

        // 6.1 若当前房间已完成压哨报名，或距离压哨报名只剩不到 25 秒（总剩余 < 80s）：原地锁房守候！
        if (curRoom.isLive && !curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= curRoom.targetJoinSec + 25)) {
            humanBurstLike();
            let waitMs = (remSec <= curRoom.targetJoinSec + 10) ? random(3000, 4800) : random(7000, 10000);
            let modeStr = curRoom.isJoined ? ("已报锁房:" + remSec + "s") : ("待压哨:" + remSec + "s");
            updateRightSideFloaty(curSniffedTitle, activeRooms, modeStr);
            sleep(waitMs);
            continue;
        }

        // 6.2 模式A下：若当前福袋非目标奖品，或连续 3 次无福袋，将该房间移出队列以便换新房间
        if (isDynamicMode && (curRoom.isBadPrize || curRoom.noBagPolls >= 3)) {
            writeLog("移出非目标/无福袋房: " + curRoom.name);
            addTempBlacklist(curRoom.name, 15);
            activeRooms.splice(curIdx, 1);
            curIdx = 0;
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.3 模式A下：若队列还没凑满 N 个，且当前房间时间充裕（> 90s），且没有其他急件 -> 继续去搜寻新房间！
        if (isDynamicMode && switchEnabled && activeRooms.length < targetMaxN && remSec > 90 && !hasUrgentRoomInQueue(activeRooms)) {
            writeLog("当前时间充裕(" + remSec + "s)，继续搜寻凑满 " + targetMaxN + " 个");
            discoverNextCandidateRoom(activeRooms, W, H);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.4 常规多房间切换（对比队列里谁更快开奖）
        let stayTime = now - curRoom.lastEnterAt;
        let cooldownOk = (now - lastSwitchAt >= SWITCH_COOLDOWN_MS);

        if (curRoom.isBadPrize || curRoom.noBagPolls >= 3 || (remSec > curRoom.targetJoinSec + 30 && stayTime >= MIN_STAY_MS)) {
            if (curRoom.noBagPolls >= 3) curRoom.noBagPolls = 0;

            let bestNextIdx = pickBestRoomByCountdown(activeRooms, curIdx);
            if (switchEnabled && bestNextIdx !== -1 && (curRoom.isBadPrize || cooldownOk)) {
                writeLog("切换至更优房间 -> " + activeRooms[bestNextIdx].name);
                updateRightSideFloaty(curSniffedTitle, activeRooms, "切往:" + activeRooms[bestNextIdx].name);
                if (switchRoomDispatcher(activeRooms[bestNextIdx], activeRooms, W, H)) {
                    curIdx = bestNextIdx;
                    lastSwitchAt = Date.now();
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyFaster(activeRooms[curIdx].name, activeRooms, W, H, 10);
                    continue;
                }
            } else if (!switchEnabled && curRoom.noBagPolls === 0 && remSec === 0) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, "刷新卡福袋");
                refreshCurrentRoom(curRoom, activeRooms, W, H);
                continue;
            }
        }

        // 7. 停留期间执行跨区换位拟人连击点赞 (2~10下)
        humanBurstLike();

        // 8. 8~11 秒随机轮询间隔
        let pollMs = random(7500, 11000);
        let stText = remSec > 0 ? ("正常监控(" + remSec + "s)") : "等待新福袋";
        updateRightSideFloaty(curSniffedTitle, activeRooms, stText);
        sleep(pollMs);
    }
}

// ==================== 7. 左上角福袋双层抗干扰识别（修复图3漏检） ====================

/**
 * 扫描左上角福袋（横向 X: 0~55% W，覆盖第1、2图标及中间蓝框位置）：
 * 1. 先查无障碍节点（带前后 .* 通配符）；
 * 2. 再用纵向窄带 (Y: 11.2% ~ 18.2% H) 做左半区 (0~28% W) 与中左区 (24~55% W) 独立分块 OCR，
 *    彻底切掉下方“99元起/汉鼎一号”等巨型海报文字对二值化的干扰！
 */
function findTopLeftFudai(W, H) {
    let fullLineReg = /.*(\d{1,2})\s*[:：]\s*(\d{2}).*/;
    let extractReg = /(\d{1,2})\s*[:：]\s*(\d{2})/;
    let roiL = 0;
    let roiT = Math.floor(H * 0.09);
    let roiW = Math.floor(W * 0.55);
    let roiH = Math.floor(H * 0.12);

    // 1. 无障碍节点通配符查找
    let node = descMatches(fullLineReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(180) ||
               textMatches(fullLineReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(180);
    if (node) {
        let b = node.bounds();
        let txt = node.desc() || node.text() || "";
        let m = txt.match(extractReg);
        let sec = m ? (parseInt(m[1]) * 60 + parseInt(m[2])) : 0;
        if (sec > 3) {
            return { x: b.centerX(), y: b.centerY() - 20, remainSec: sec };
        }
    }

    // 2. 分块抗干扰 OCR：将左上角福袋窄带 (Y: 11% ~ 18.5% H) 分为左块 (0~28% W) 和中块 (24~55% W)
    let bandTop = Math.floor(H * 0.11);
    let bandHeight = Math.floor(H * 0.078);
    let subBoxes = [
        { left: 0, width: Math.floor(W * 0.28) },
        { left: Math.floor(W * 0.24), width: Math.floor(W * 0.31) }
    ];

    let statusFallback = null;

    for (let bIdx = 0; bIdx < subBoxes.length; bIdx++) {
        let box = subBoxes[bIdx];
        let res = recognizeRegion(box.left, bandTop, box.width, bandHeight);
        for (let i = 0; i < res.length; i++) {
            let item = res[i];
            let t = item.text;
            let m = t.match(extractReg);
            if (m) {
                let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
                if (sec > 3) {
                    return {
                        x: item.bounds.centerX() + box.left,
                        y: item.bounds.centerY() + bandTop - 18,
                        remainSec: sec
                    };
                }
            }
            if (t.indexOf("待参与") !== -1 || t.indexOf("已参与") !== -1 || t.indexOf("参与成功") !== -1 || t.indexOf("福袋") !== -1) {
                statusFallback = {
                    x: item.bounds.centerX() + box.left,
                    y: item.bounds.centerY() + bandTop - 18,
                    remainSec: 0
                };
            }
        }
    }

    return statusFallback;
}

// ==================== 8. 严格列表滑屏找房与模式A自动建池 ====================

/**
 * 方式1（推荐）：点右上角 X 退回“正在直播”关注列表，严格按多词匹配寻找目标直播间；
 * 若第一屏没找到（如汉鼎排在第3、4排），自动向下滚动最多 4 屏寻找，绝不乱点其他“官方”店！
 */
function switchByCloseToLiveList(targetRoom, activeRooms, W, H) {
    if (!textContains("正在直播").findOne(300)) {
        safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
        sleep(random(1300, 2000));
    }

    if (!textContains("正在直播").findOne(600) && !textContains("直播中").findOne(600)) {
        back();
        sleep(random(1500, 2200));
    }

    for (let page = 0; page < 4; page++) {
        let listTop = Math.floor(H * 0.16);
        let listHeight = Math.floor(H * 0.72);
        let res = recognizeRegion(0, listTop, W, listHeight);

        for (let i = 0; i < res.length; i++) {
            let item = res[i];
            if (isStrictRoomMatch(item.text, targetRoom)) {
                let tx = item.bounds.centerX();
                let ty = item.bounds.centerY() + listTop - 65;
                writeLog("列表第" + (page + 1) + "屏匹配成功: " + targetRoom.name);
                safeClick(tx, ty, 10);
                sleep(random(1600, 2300));

                // 进房后立即验证左上角真实店名，防止列表刚刷新导致点偏
                let sniff = sniffCurrentRoom(W, H, activeRooms);
                if (sniff.matchedIdx !== -1 && activeRooms[sniff.matchedIdx].name === targetRoom.name) {
                    targetRoom.failEnterCount = 0;
                    return true;
                } else if (isStrictRoomMatch(sniff.rawCleanTitle, targetRoom)) {
                    targetRoom.failEnterCount = 0;
                    return true;
                } else {
                    writeLog("进房核验不符(" + sniff.displayTitle + ")，退回列表重试");
                    safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
                    sleep(1500);
                    break;
                }
            }
        }

        // 当前屏未找到目标直播间，向上滑动屏幕（往下翻看更多关注的主播）
        writeLog("列表第" + (page + 1) + "屏未见[" + targetRoom.name + "]，下滑翻找...");
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.75), Math.floor(W * 0.5), Math.floor(H * 0.26), random(380, 520));
        sleep(random(1500, 2100));
    }

    targetRoom.failEnterCount += 1;
    writeLog("列表翻找4屏仍未见: " + targetRoom.name);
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

/**
 * 模式A专属：进入未知直播间后，自动读取左上角直播间名称，并点开福袋检测是否为目标奖品（如鱼竿）
 */
function probeNewRoomForTargetPrize(W, H, sniffInfo, activeRooms) {
    let rawTitle = sniffInfo.rawCleanTitle || "";
    if (!rawTitle || rawTitle.length < 2) {
        sleep(1200);
        let retrySniff = sniffCurrentRoom(W, H, activeRooms);
        rawTitle = retrySniff.rawCleanTitle || "";
    }

    if (isInTempBlacklist(rawTitle)) {
        return { addedIdx: -1 };
    }

    let topBag = findTopLeftFudai(W, H);
    if (!topBag) {
        sleep(3500);
        topBag = findTopLeftFudai(W, H);
    }
    if (!topBag) {
        addTempBlacklist(rawTitle || "无福袋房", 12);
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

    if (storage.get("onlyTargetPrize", true) && !checkIsTargetPrize(prizeAreaText)) {
        writeLog("发现福袋但非目标奖品[" + prizeAreaText.trim().slice(0, 10) + "]，跳过");
        safeClick(W * 0.5, H * 0.25, 12);
        addTempBlacklist(rawTitle, 20);
        return { addedIdx: -1 };
    }

    let roomName = rawTitle ? rawTitle.slice(0, 7) : ("目标店" + (activeRooms.length + 1));
    let keyPrefix = rawTitle ? rawTitle.slice(0, 4) : roomName;
    let newRoom = createRoomEntry(activeRooms.length, roomName, keyPrefix + "*");
    if (parsedSec > 0) newRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
    newRoom.inspectedBagId = computeBagId(newRoom.name, newRoom.currentBagEndAt);

    activeRooms.push(newRoom);
    writeLog("🎯 模式A自动读取并纳入: " + roomName);

    if (parsedSec > 0 && parsedSec <= newRoom.targetJoinSec) {
        inspectAndJoinInsidePopup(W, H, newRoom);
    } else {
        safeClick(W * 0.5, H * 0.25, 12);
    }
    return { addedIdx: activeRooms.length - 1 };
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

    for (let page = 0; page < 4; page++) {
        let listTop = Math.floor(H * 0.16);
        let res = recognizeRegion(0, listTop, W, Math.floor(H * 0.72));

        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text.replace(/\s+/g, "");
            if (txt.length < 3 || txt.indexOf("正在直播") !== -1 || txt.indexOf("直播中") !== -1 || txt.indexOf("卖货") !== -1) continue;
            let isShop = (txt.indexOf("店") !== -1 || txt.indexOf("旗舰") !== -1 || txt.indexOf("专卖") !== -1 ||
                          txt.indexOf("钓") !== -1 || txt.indexOf("渔") !== -1 || txt.indexOf("官方") !== -1);
            if (!isShop || isInTempBlacklist(txt)) continue;

            let inQueue = false;
            for (let k = 0; k < activeRooms.length; k++) {
                if (isStrictRoomMatch(txt, activeRooms[k])) { inQueue = true; break; }
            }
            if (inQueue) continue;

            let tx = res[i].bounds.centerX();
            let ty = res[i].bounds.centerY() + listTop - 65;
            writeLog("模式A进入候选直播间: " + txt.slice(0, 8));
            safeClick(tx, ty, 10);
            return true;
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.75), Math.floor(W * 0.5), Math.floor(H * 0.26), random(380, 500));
        sleep(1600);
    }
    return false;
}

// ==================== 9. 弹窗内奖品过滤、45~60s压哨报名与二次开窗核验 ====================

function checkIsTargetPrize(prizeText) {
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

    if (fullPopupText.indexOf("任务已完成") !== -1 || fullPopupText.indexOf("请勿离开直播间") !== -1 || fullPopupText.indexOf("失去抽奖资格") !== -1) {
        if (!curRoom.isJoined) {
            curRoom.isJoined = true;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("弹窗核实已报名 [" + curRoom.name + "]，统计+1");
        }
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    if (storage.get("onlyTargetPrize", true) && (fullPopupText.indexOf("福袋") !== -1 || fullPopupText.indexOf("参考价值") !== -1 || fullPopupText.indexOf("免费购") !== -1)) {
        if (!checkIsTargetPrize(prizeAreaText)) {
            curRoom.isBadPrize = true;
            writeLog("过滤非目标奖品 [" + prizeAreaText.trim().slice(0, 10) + "]");
            safeClick(W * 0.5, H * 0.25, 12);
            return;
        } else {
            curRoom.isBadPrize = false;
        }
    }

    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;
    if (remainSec > curRoom.targetJoinSec) {
        writeLog("剩余 " + remainSec + "s (定于 " + curRoom.targetJoinSec + "s 压哨)，先收起弹窗");
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("一键发表评论") !== -1 || txt.indexOf("发表评论") !== -1 || txt.indexOf("一键发评论") !== -1 || txt.indexOf("参与福袋") !== -1) {
            let btnX = res[i].bounds.centerX();
            let btnY = res[i].bounds.centerY() + popTop;
            writeLog("压哨时间到(" + remainSec + "s)，点击: " + txt);
            safeClick(btnX, btnY, 10);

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
                        writeLog("✅ 二次开窗核验通过！已锁房等待开奖");
                    } else {
                        writeLog("⚠️ 二次核验未见完成标志，下一轮将重试");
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
    if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
        discoverNextCandidateRoom(activeRooms, W, H);
        return;
    }
    if (activeRooms.length > 0) {
        let nextIdx = pickBestRoomByCountdown(activeRooms, curIdx);
        if (nextIdx === -1) nextIdx = 0;
        switchRoomDispatcher(activeRooms[nextIdx], activeRooms, W, H);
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
        waitRoomReadyFaster("滑动探新房", activeRooms, W, H, 9);
    } else {
        enterUnexploredRoomFromList(activeRooms, W, H);
        waitRoomReadyFaster("列表探新房", activeRooms, W, H, 9);
    }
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
        updateRightSideFloaty(titleStr, activeRooms, "加载中(" + sec + "s)");
        let bag = findTopLeftFudai(W, H);
        if (bag) return bag;
        sleep(1200);
    }
    return null;
}

function refreshCurrentRoom(curRoom, activeRooms, W, H) {
    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    swipe(sx, Math.floor(H * 0.76), ex, Math.floor(H * 0.22), random(320, 480));
    sleep(random(2500, 3800));
    swipe(ex, Math.floor(H * 0.24), sx, Math.floor(H * 0.78), random(320, 480));
    waitRoomReadyFaster(curRoom.name, activeRooms, W, H, 10);
}
