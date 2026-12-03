"ui";

/**
 * 抖音鱼竿/通用多直播间福袋助手 v8.5 (文件版本: douyin_fudai_v7-v3.js)
 *
 * 本次针对实机图1、图2反馈的全面修复与升级：
 * 1. [修复图1悬浮窗行距过大 + 改为“1.全名 + 换行显示状态”]
 *    - 查明根因：AutoJs6 的 <text> 控件在设置 lineSpacingMultiplier 属性时存在底层 Bug，会导致每个换行符 \n 之间产生巨大空白；
 *    - 彻底移除 lineSpacingMultiplier，改为 6 个独立紧凑型 <text> 槽位 (includeFontPadding="false")，
 *      严格按“1.全名 \n 剩余时间状态”双行紧凑展示，两行之间零多余空隙！
 * 2. [修复图1列表滑到底部“暂时没有更多了”卡死问题]
 *    - 每次退回“正在直播”列表找房时，先自动执行 scrollLiveListToTop() 快速下拉回到列表最顶部，再从顶往下依次找房；
 *    - 向下翻找时实时检测“暂时没有更多了”，一旦到底立即停止下滑并回顶，连续2轮全列表未见该主播自动标记“已下播”。
 * 3. [修复图2左上角福袋已出现(01:18叠在“3重补贴”大字上)却一直显示“等福袋”的问题]
 *    - 升级为“三重混合识别引擎”：① 无障碍节点匹配 + ② 宽松OCR(支持漏冒号的4位数字及待参与/已参与) + ③ 福袋粉紫色图标多点找色；
 *    - 即使福袋底下的小字 01:18 被海报大字“3重补贴”干扰导致OCR认不出字，也能通过超级福袋特有的粉紫色袋身秒级定位点开弹窗读取精确时间！
 */

let storage = storages.create("fishing_rod_fudai_v85");

// 默认预设的 6 个固定直播间（强制带品牌前缀）
const DEFAULT_FIXED_ROOMS = [
    { enabled: true,  name: "汉鼎官方旗舰店", matchKey: "汉鼎*官方*" },
    { enabled: true,  name: "汉鼎户外旗舰店", matchKey: "汉鼎*户外*" },
    { enabled: false, name: "沃鼎官方旗舰店", matchKey: "沃鼎*官方*" },
    { enabled: false, name: "光威鑫东专卖店", matchKey: "光威*" },
    { enabled: false, name: "富源百川官方店", matchKey: "富源*百川*" },
    { enabled: false, name: "美人鱼官方旗舰", matchKey: "美人鱼*官方*" }
];

function sanitizeMatchKey(roomName, rawKey) {
    let nameStr = String(roomName || "").trim();
    let keyStr = String(rawKey || "").trim();
    if (!keyStr) return nameStr.slice(0, 4) + "*";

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

// ==================== 1. UI 可视化详细配置界面 ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音多直播间福袋助手 v8.5" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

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
                        <text text="浮窗显示全名" w="0dp" layout_weight="1.25" textSize="11sp" textColor="#666666"/>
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

            {/* 二、进房等待秒数、压哨报名、奖品过滤与切房设置 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、进房等待、压哨报名、奖品过滤与切房设置" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    
                    <horizontal gravity="center_vertical">
                        <text text="进房等待福袋：" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec', '18')}}" w="45dp" textSize="12sp"/>
                        <text text="秒 (每1.2s扫一次，出福袋即提前操作)" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>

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
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', '钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿,钓杆,鱼杆,综合杆,单杆')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除干扰词：" textSize="12sp" w="85dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', '竿包,杆包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>

                    <Switch id="colorIconDetectToggle" text="开启福袋粉紫图标颜色辅助定位 (解决背景大字遮挡数字)" checked="{{storage.get('colorIconDetect', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="reopenVerifyToggle" text="报名后再次点开福袋确认“任务已完成”(防假报名)" checked="{{storage.get('reopenVerify', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="switchRoomToggle" text="开启多直播间智能切换 (单直播间卡福袋自动上下滑刷新)" checked="{{storage.get('switchRoom', true)}}" textSize="12sp" margin="0 2"/>

                    <text text="切换直播间与寻找新直播间方式：" textSize="12sp" textColor="#444444" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="vertical">
                        <radio id="methodCloseList" text="方式1：点右上角X从关注“正在直播”列表进 (自动回顶再下翻)" checked="{{storage.get('switchMethod', 'list') === 'list'}}" textSize="12sp"/>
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
        ui.run(() => { keyIds[i].setText(rKey); });
        storage.put("fixed_room_" + i, {
            enabled: chkIds[i].isChecked(),
            name: rName,
            matchKey: rKey
        });
    }

    let waitS = parseInt(ui.enterWaitSec.text().trim()) || 18;
    storage.put("enterWaitSec", Math.max(8, Math.min(35, waitS)));

    let minS = parseInt(ui.joinMinSec.text().trim()) || 45;
    let maxS = parseInt(ui.joinMaxSec.text().trim()) || 60;
    if (minS > maxS) { let tmp = minS; minS = maxS; maxS = tmp; }

    storage.put("joinMinSec", minS);
    storage.put("joinMaxSec", maxS);
    storage.put("onlyTargetPrize", ui.onlyTargetPrizeToggle.isChecked());
    storage.put("prizeWhiteWords", ui.prizeWhiteWords.text().trim());
    storage.put("prizeBlackWords", ui.prizeBlackWords.text().trim());
    storage.put("colorIconDetect", ui.colorIconDetectToggle.isChecked());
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

// ==================== 3. 零空隙紧凑型右侧悬浮窗（1.全名 + 换行状态） ====================

/**
 * 彻底抛弃会导致 AutoJs6 插入大段空白的 lineSpacingMultiplier 属性！
 * 改用独立零边距 <text> 列表项 (includeFontPadding="false")，按“1.全名 + 换行状态”紧凑排列。
 */
function initCompactRightFloaty() {
    floatWindow = floaty.rawWindow(
        <frame id="fwRoot" bg="#CC000000" padding="5 4" cornerRadius="5dp">
            <vertical w="138dp" margin="0" padding="0">
                <horizontal gravity="center_vertical" margin="0" padding="0">
                    <text text="当前:" textColor="#BBBBBB" textSize="9.5sp" includeFontPadding="false"/>
                    <text id="fwCurName" text="识别中..." textColor="#00FF7F" textSize="10sp" textStyle="bold" maxLines="1" ellipsize="end" marginLeft="2dp" includeFontPadding="false"/>
                </horizontal>
                <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>

                {/* 独立槽位 0~7，彻底消除多行文本内部诡异大空隙，未启用的槽位 visibility="gone" 完全不占空间 */}
                <vertical id="fwListContainer" margin="0" padding="0">
                    <text id="fwItem0" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                    <text id="fwItem1" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                    <text id="fwItem2" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                    <text id="fwItem3" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                    <text id="fwItem4" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                    <text id="fwItem5" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                    <text id="fwItem6" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                    <text id="fwItem7" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                </vertical>

                <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>
                <text id="fwBottomStat" text="已抢:0次 | 待机" textColor="#FFD700" textSize="8.5sp" maxLines="1" ellipsize="end" includeFontPadding="false"/>
            </vertical>
        </frame>
    );
    // 放置在屏幕右侧、中间靠上 (X: 60% W, Y: 20% H)
    floatWindow.setPosition(Math.floor(device.width * 0.60), Math.floor(device.height * 0.20));
    floatWindow.setTouchable(false);
}

function setFloatyVisible(visible) {
    if (!floatWindow) return;
    ui.run(() => {
        try {
            if (floatWindow && floatWindow.fwRoot) {
                floatWindow.fwRoot.setVisibility(visible ? 0 : 4);
            }
        } catch (e) {}
    });
    sleep(120);
}

/**
 * 严格按用户要求的样式更新悬浮窗：
 * 1.全名
 *   后面的换行(剩余时间与状态)
 * 2.全名
 *   后面的换行(剩余时间与状态)
 */
function updateRightSideFloaty(curSniffedTitle, activeRooms, actionStatus) {
    if (!floatWindow) return;
    let now = Date.now();
    let itemTexts = [];

    if (activeRooms.length === 0) {
        itemTexts.push("正在搜寻目标直播间...");
    } else {
        for (let i = 0; i < Math.min(8, activeRooms.length); i++) {
            let r = activeRooms[i];
            let fullName = r.name;

            let statusSecondLine = "   无福袋";
            if (!r.isLive) {
                statusSecondLine = "   已下播";
            } else if (r.currentBagEndAt > now) {
                let rem = Math.max(0, Math.round((r.currentBagEndAt - now) / 1000));
                let mm = Math.floor(rem / 60);
                let ss = rem % 60;
                let fmt = (mm < 10 ? "0" + mm : mm) + ":" + (ss < 10 ? "0" + ss : ss);

                if (r.isJoined) {
                    statusSecondLine = "   " + fmt + " (已报名锁房)";
                } else if (r.isBadPrize) {
                    statusSecondLine = "   " + fmt + " (非目标跳过)";
                } else {
                    statusSecondLine = "   " + fmt + " (" + r.targetJoinSec + "s压哨)";
                }
            }

            // 第一行：序号.全名，第二行：缩进状态
            itemTexts.push((i + 1) + "." + fullName + "\n" + statusSecondLine);
        }
    }

    let joinCount = storage.get("joinCount", 0);

    ui.run(() => {
        if (!floatWindow) return;
        floatWindow.fwCurName.setText(curSniffedTitle || "识别中");
        floatWindow.fwBottomStat.setText("已抢:" + joinCount + "次 | " + (actionStatus || "监控中"));

        let itemViews = [
            floatWindow.fwItem0, floatWindow.fwItem1, floatWindow.fwItem2, floatWindow.fwItem3,
            floatWindow.fwItem4, floatWindow.fwItem5, floatWindow.fwItem6, floatWindow.fwItem7
        ];
        for (let idx = 0; idx < 8; idx++) {
            if (idx < itemTexts.length) {
                itemViews[idx].setText(itemTexts[idx]);
                itemViews[idx].setVisibility(0); // VISIBLE
            } else {
                itemViews[idx].setText("");
                itemViews[idx].setVisibility(8); // GONE (完全隐藏不占高度)
            }
        }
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

function safeClick(x, y, customMaxOffset) {
    let maxOff = customMaxOffset || 12;
    let minOff = Math.min(5, maxOff);
    let ox = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let oy = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let tx = Math.max(10, Math.min(device.width - 10, Math.floor(x + ox)));
    let ty = Math.max(10, Math.min(device.height - 10, Math.floor(y + oy)));

    press(tx, ty, random(45, 95));
    sleep(random(1400, 3200));
}

function humanBurstLike() {
    if (!storage.get("randomLike", true)) return;
    if (random(1, 100) > 65) return;

    let W = device.width;
    let H = device.height;

    let zones = [
        { xMin: 0.32, xMax: 0.43, yMin: 0.36, yMax: 0.44 },
        { xMin: 0.46, xMax: 0.57, yMin: 0.36, yMax: 0.44 },
        { xMin: 0.38, xMax: 0.50, yMin: 0.45, yMax: 0.52 },
        { xMin: 0.32, xMax: 0.43, yMin: 0.52, yMax: 0.60 },
        { xMin: 0.46, xMax: 0.57, yMin: 0.52, yMax: 0.60 }
    ];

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

    let tapCount = random(2, 10);
    let curX = baseX;
    let curY = baseY;

    for (let i = 0; i < tapCount; i++) {
        let driftX = (random(0, 1) === 0 ? 1 : -1) * random(3, 8);
        let driftY = (random(0, 1) === 0 ? 1 : -1) * random(3, 8);
        curX = Math.max(baseX - 18, Math.min(baseX + 18, curX + driftX));
        curY = Math.max(baseY - 18, Math.min(baseY + 18, curY + driftY));

        press(curX, curY, random(35, 68));
        if (i > 4 && random(1, 10) <= 3) {
            sleep(random(155, 210));
        } else {
            sleep(random(75, 138));
        }
    }
    sleep(random(1100, 2200));
}

// ==================== 5. 页面状态判定、回顶控制与严格店名读取 ====================

function dismissUnexpectedPopups(W, H) {
    let shareNode = textContains("分享给").findOne(150) || textContains("投诉举报").findOne(150) || textContains("分享页面").findOne(150);
    if (shareNode) {
        writeLog("检测到意外分享菜单，自动关闭");
        back();
        sleep(1200);
        return true;
    }
    return false;
}

function isOnLiveListPage(W, H) {
    dismissUnexpectedPopups(W, H);
    if (textContains("正在直播").findOne(220) ||
        textContains("暂时没有更多了").findOne(150) ||
        textContains("直播中").boundsInside(0, 0, Math.floor(W * 0.45), Math.floor(H * 0.20)).findOne(180)) {
        return true;
    }
    let topCenter = recognizeRegion(Math.floor(W * 0.35), Math.floor(H * 0.04), Math.floor(W * 0.30), Math.floor(H * 0.05));
    for (let i = 0; i < topCenter.length; i++) {
        if (topCenter[i].text.indexOf("正在直") !== -1 || topCenter[i].text.indexOf("直播") !== -1) {
            return true;
        }
    }
    return false;
}

/**
 * 检测“正在直播”列表是否已经滑到了最底部（出现图1中的“暂时没有更多了”）
 */
function isLiveListAtBottom(W, H) {
    if (textContains("暂时没有更多了").findOne(180) || descContains("暂时没有更多了").findOne(150)) {
        return true;
    }
    let botRes = recognizeRegion(Math.floor(W * 0.25), Math.floor(H * 0.85), Math.floor(W * 0.50), Math.floor(H * 0.12));
    for (let i = 0; i < botRes.length; i++) {
        if (botRes[i].text.indexOf("没有更多") !== -1 || botRes[i].text.indexOf("暂时没有") !== -1) {
            return true;
        }
    }
    return false;
}

/**
 * 【修复图1滑到底部卡死】：在“正在直播”列表页找房前，先快速向下拉动屏幕回到列表最顶部！
 * 无论之前从排在后面的 B 直播间出来时列表停留在多靠下的位置，先回顶再从第 1 屏往下找，100% 不会漏掉排在前面的 A 直播间！
 */
function scrollLiveListToTop(W, H) {
    // 如果左上角已经能看到“直播中”小标题(位于列表最顶部 Y:10%~16%)，说明已经在最顶了，只需轻轻下拉刷新一下
    let atTopHeader = textContains("直播中").boundsInside(0, Math.floor(H * 0.08), Math.floor(W * 0.40), Math.floor(H * 0.17)).findOne(180);
    if (atTopHeader && !isLiveListAtBottom(W, H)) {
        return;
    }

    writeLog("正在将直播列表滑回最顶部...");
    for (let i = 0; i < 4; i++) {
        // 手指从上往下大幅滑动 (Y: 22% -> 82%)，让列表快速回到最顶端
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.22), Math.floor(W * 0.5), Math.floor(H * 0.82), random(240, 340));
        sleep(random(700, 1000));
        let topNow = textContains("直播中").boundsInside(0, Math.floor(H * 0.08), Math.floor(W * 0.40), Math.floor(H * 0.18)).findOne(200);
        if (topNow) {
            break;
        }
    }
    sleep(800);
}

function safeExitRoomToLiveList(W, H) {
    if (isOnLiveListPage(W, H)) {
        return true;
    }
    safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
    sleep(random(1300, 1900));

    if (!isOnLiveListPage(W, H)) {
        back();
        sleep(random(1400, 2000));
    }
    dismissUnexpectedPopups(W, H);
    return isOnLiveListPage(W, H);
}

function isStrictRoomMatch(candidateText, roomObj) {
    if (!candidateText || !roomObj) return false;
    let cleanCand = String(candidateText).replace(/\s+/g, "");
    if (cleanCand.length < 2) return false;

    let effectiveKey = sanitizeMatchKey(roomObj.name, roomObj.matchKey);
    let parts = effectiveKey.split("*").map(s => s.trim()).filter(s => s.length > 0);
    if (parts.length === 0) return false;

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
        wrongRoomStrikes: 0,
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

function extractPureBrandKey(rawTitle) {
    if (!rawTitle) return "";
    let cleaned = String(rawTitle)
        .replace(/官方旗舰店|旗舰店|专卖店|专营店|官方店|官方|户外|直播间|正在直播|直播中|关注的店|互关|关注|抖音/g, "")
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    if (cleaned.length < 2) return "";
    return cleaned.slice(0, 4);
}

function addTempBlacklist(rawTitle, minutes) {
    let brandKey = extractPureBrandKey(rawTitle);
    if (brandKey.length >= 2) {
        tempSkipBlacklist[brandKey] = Date.now() + minutes * 60 * 1000;
        writeLog("暂跳过品牌[" + brandKey + "] " + minutes + "分");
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

function sniffCurrentRoom(W, H, activeRooms) {
    if (textContains("正在直播").findOne(150) || textContains("暂时没有更多了").findOne(120)) {
        return { isListPage: true, matchedIdx: -1, displayTitle: "正在直播列表", rawCleanTitle: "" };
    }

    let roiL = Math.floor(W * 0.138);
    let roiT = Math.floor(H * 0.042);
    let roiW = Math.floor(W * 0.297);
    let roiH = Math.floor(H * 0.026);

    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let titleParts = [];
    for (let i = 0; i < res.length; i++) {
        let t = res[i].text;
        if (t.indexOf("抖音旗舰") !== -1 || t.indexOf("关注的店") !== -1 || t.indexOf("互关") !== -1 ||
            t.indexOf("销量") !== -1 || t.indexOf("搜过") !== -1 || t.indexOf("口碑") !== -1 ||
            t.indexOf("好评") !== -1 || t.indexOf("服务") !== -1 || t.indexOf("正在直") !== -1) {
            continue;
        }
        titleParts.push(t);
    }

    let combinedTitle = titleParts.join("").replace(/\s+/g, "");
    combinedTitle = combinedTitle.replace(/关注的店|互关|已关注|\+关注|关注|抖音旗舰|正在直播|正在直|直播中/g, "");
    let cleanName = combinedTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    cleanName = cleanName.replace(/^[A-Za-z0-9](?=[\u4e00-\u9fa5])/, "");
    cleanName = cleanName.replace(/旗舰店直$/, "旗舰店");

    for (let i = 0; i < activeRooms.length; i++) {
        if (isStrictRoomMatch(cleanName, activeRooms[i])) {
            return { isListPage: false, matchedIdx: i, displayTitle: activeRooms[i].name, rawCleanTitle: cleanName };
        }
    }

    let nodes = className("android.widget.TextView").boundsInside(Math.floor(W * 0.13), Math.floor(H * 0.038), Math.floor(W * 0.45), Math.floor(H * 0.072)).find();
    for (let i = 0; i < nodes.length; i++) {
        let nt = (nodes[i].text() || "").trim();
        nt = nt.replace(/关注的店|互关|\+关注|关注|抖音旗舰|正在直播/g, "").replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
        if (nt.length >= 3) {
            for (let k = 0; k < activeRooms.length; k++) {
                if (isStrictRoomMatch(nt, activeRooms[k])) {
                    return { isListPage: false, matchedIdx: k, displayTitle: activeRooms[k].name, rawCleanTitle: nt };
                }
            }
            if (!cleanName) cleanName = nt;
        }
    }

    let shortDisplay = cleanName ? (cleanName.length > 8 ? cleanName.slice(0, 8) + ".." : cleanName) : "识别中..";
    return { isListPage: false, matchedIdx: -1, displayTitle: shortDisplay, rawCleanTitle: cleanName };
}

// ==================== 6. 双模式主调度引擎 ====================

function runPatrolEngine() {
    let W = device.width;
    let H = device.height;
    let isDynamicMode = (storage.get("patrolMode", "fixed") === "dynamic");
    let targetMaxN = isDynamicMode ? storage.get("dynamicMaxN", 6) : 6;
    let enterWaitSec = storage.get("enterWaitSec", 18);
    let activeRooms = initActiveRoomsByMode();
    let curIdx = 0;
    let curSniffedTitle = activeRooms.length > 0 ? activeRooms[0].name : "待探测";

    const MIN_STAY_MS = 18000;
    const SWITCH_COOLDOWN_MS = 20000;
    let lastSwitchAt = 0;
    let lastFoundBagGlobalAt = Date.now();

    if (!isOnLiveListPage(W, H)) {
        waitRoomReadyPatiently(curSniffedTitle, activeRooms, W, H, enterWaitSec);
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

        dismissUnexpectedPopups(W, H);

        // 0. 若当前处于“正在直播”关注列表页，立即选房进入（若全部下播则自动回桌面）
        if (isOnLiveListPage(W, H)) {
            if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
                updateRightSideFloaty("正在直播列表", activeRooms, "搜寻新房(" + activeRooms.length + "/" + targetMaxN + ")");
                if (enterUnexploredRoomFromList(activeRooms, W, H)) {
                    waitRoomReadyPatiently("新进直播间", activeRooms, W, H, enterWaitSec);
                } else {
                    sleep(2500);
                }
            } else if (activeRooms.length > 0) {
                let bestIdx = pickBestRoomByCountdown(activeRooms, -1);
                if (bestIdx === -1) {
                    // 检查是否还有任何标记为 isLive 的房间
                    let anyLiveIdx = -1;
                    for (let i = 0; i < activeRooms.length; i++) {
                        if (activeRooms[i].isLive) { anyLiveIdx = i; break; }
                    }
                    if (anyLiveIdx === -1) {
                        writeLog("所有指定直播间均已下播，脚本结束");
                        updateRightSideFloaty("全部已下播", activeRooms, "均下播结束");
                        if (storage.get("autoHome", true)) home();
                        break;
                    }
                    bestIdx = anyLiveIdx;
                }
                if (switchByCloseToLiveList(activeRooms[bestIdx], activeRooms, W, H)) {
                    curIdx = bestIdx;
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyPatiently(activeRooms[curIdx].name, activeRooms, W, H, enterWaitSec);
                } else {
                    sleep(2000);
                }
            }
            continue;
        }

        // 1. 实时读取直播间左上角第一行真实店名
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.isListPage) {
            continue;
        }
        if (sniff.rawCleanTitle) {
            curSniffedTitle = sniff.displayTitle;
        }

        // 2. 处理当前画面与队列的关系
        if (sniff.matchedIdx === -1) {
            if (isDynamicMode) {
                if (activeRooms.length < targetMaxN) {
                    updateRightSideFloaty(curSniffedTitle, activeRooms, "探测福袋(" + enterWaitSec + "s)");
                    let probeRes = probeNewRoomForTargetPrize(W, H, sniff, activeRooms, enterWaitSec);
                    if (probeRes.addedIdx !== -1) {
                        lastFoundBagGlobalAt = Date.now();
                        curIdx = probeRes.addedIdx;
                        activeRooms[curIdx].lastEnterAt = Date.now();
                        refreshStatUI();
                    } else {
                        moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H, enterWaitSec);
                        continue;
                    }
                } else {
                    moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H, enterWaitSec);
                    continue;
                }
            } else {
                let curTarget = activeRooms[curIdx] || activeRooms[0];
                if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 3) {
                    curTarget.wrongRoomStrikes = (curTarget.wrongRoomStrikes || 0) + 1;
                    writeLog("店名核验[" + sniff.rawCleanTitle + "] (" + curTarget.wrongRoomStrikes + "/2)");
                    if (curTarget.wrongRoomStrikes >= 2) {
                        curTarget.wrongRoomStrikes = 0;
                        writeLog("确认非指定房间[" + sniff.rawCleanTitle + "]，退回列表重找");
                        updateRightSideFloaty(curSniffedTitle, activeRooms, "非目标房重找");
                        let targetIdx = pickBestRoomByCountdown(activeRooms, -1);
                        if (targetIdx === -1) targetIdx = curIdx;
                        if (switchRoomDispatcher(activeRooms[targetIdx], activeRooms, W, H)) {
                            curIdx = targetIdx;
                            lastSwitchAt = Date.now();
                            activeRooms[curIdx].lastEnterAt = Date.now();
                            waitRoomReadyPatiently(activeRooms[curIdx].name, activeRooms, W, H, enterWaitSec);
                        }
                        continue;
                    }
                }
            }
        } else {
            curIdx = sniff.matchedIdx;
            activeRooms[curIdx].wrongRoomStrikes = 0;
            curSniffedTitle = activeRooms[curIdx].name;
        }

        if (activeRooms.length === 0) {
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H, enterWaitSec);
            continue;
        }

        let curRoom = activeRooms[curIdx] || activeRooms[0];

        // 3. 清理可能弹出的“未中奖/我知道了”或中奖弹窗
        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            updateRightSideFloaty(curSniffedTitle, activeRooms, "开奖已清理");
            sleep(random(4500, 6500));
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
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, curIdx, W, H, enterWaitSec);
            continue;
        }

        // 5. 扫描左上角福袋（三重混合识别：节点 + 宽松OCR + 粉紫福袋图标颜色识别）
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
            // 若是通过颜色图标找到的福袋(remainSec === 0)且当前房间还没有倒计时记录，立即点开弹窗读取精确倒计时！
            let needOpenInspect = (curRoom.inspectedBagId !== curBagId) || (topBag.remainSec === 0 && curRoom.currentBagEndAt <= Date.now());
            let remSecNow = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 999;
            let inLastMinuteWindow = (!curRoom.isJoined && !curRoom.isBadPrize && remSecNow <= curRoom.targetJoinSec && remSecNow > 2);

            if (needOpenInspect || inLastMinuteWindow) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, inLastMinuteWindow ? "压哨点福袋" : "点开读时间");
                safeClick(topBag.x, topBag.y, 6);
                inspectAndJoinInsidePopup(W, H, curRoom);
                refreshStatUI();
            }
        } else {
            if (curRoom.currentBagEndAt > Date.now() + 3000) {
                curRoom.noBagPolls = 0;
            } else {
                curRoom.noBagPolls += 1;
                resetRoomBagState(curRoom);
                updateRightSideFloaty(curSniffedTitle, activeRooms, "未见福袋(" + curRoom.noBagPolls + "/3)");
            }
        }

        // 6. 调度决策：压哨锁房 / 单房间卡福袋上下滑刷新 / 多房间切换
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;
        let switchEnabled = storage.get("switchRoom", true);

        // 6.1 若当前房间已完成压哨报名，或距离压哨报名只剩不到 25 秒（总剩余 < 80s）：原地锁房守候！
        if (curRoom.isLive && !curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= curRoom.targetJoinSec + 25)) {
            humanBurstLike();
            let waitMs = (remSec <= curRoom.targetJoinSec + 10) ? random(2800, 4500) : random(6500, 9500);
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
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.3 模式A下：若队列还没凑满 N 个，且当前房间时间充裕（> 90s），且没有其他急件 -> 继续去搜寻新房间！
        if (isDynamicMode && switchEnabled && activeRooms.length < targetMaxN && remSec > 90 && !hasUrgentRoomInQueue(activeRooms)) {
            writeLog("当前时间充裕(" + remSec + "s)，继续搜寻凑满 " + targetMaxN + " 个");
            discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.4 模式B下：处理连续 3 次未检测到福袋（开奖动画后新福袋卡住不显示）或多房间比时切换
        let stayTime = now - curRoom.lastEnterAt;
        let cooldownOk = (now - lastSwitchAt >= SWITCH_COOLDOWN_MS);
        let stuckNoBag = (curRoom.noBagPolls >= 3);

        if (curRoom.isBadPrize || stuckNoBag || (remSec > curRoom.targetJoinSec + 30 && stayTime >= MIN_STAY_MS)) {
            if (stuckNoBag) curRoom.noBagPolls = 0;

            let bestNextIdx = (switchEnabled && activeRooms.length > 1) ? pickBestRoomByCountdown(activeRooms, curIdx) : -1;

            if (bestNextIdx !== -1 && (curRoom.isBadPrize || cooldownOk)) {
                writeLog("切换至更优房间 -> " + activeRooms[bestNextIdx].name);
                updateRightSideFloaty(curSniffedTitle, activeRooms, "切往:" + activeRooms[bestNextIdx].name);
                if (switchRoomDispatcher(activeRooms[bestNextIdx], activeRooms, W, H)) {
                    curIdx = bestNextIdx;
                    lastSwitchAt = Date.now();
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyPatiently(activeRooms[curIdx].name, activeRooms, W, H, enterWaitSec);
                    continue;
                }
            } else if (stuckNoBag) {
                writeLog(curRoom.name + " 新福袋未显示，执行上下滑回来刷新图标");
                updateRightSideFloaty(curSniffedTitle, activeRooms, "上下滑刷新福袋");
                refreshCurrentRoom(curRoom, activeRooms, W, H, enterWaitSec);
                continue;
            }
        }

        // 7. 停留期间执行跨区换位拟人连击点赞 (2~10下)
        humanBurstLike();

        // 8. 7.5~11 秒随机轮询间隔
        let pollMs = random(7500, 11000);
        let stText = remSec > 0 ? ("正常监控(" + remSec + "s)") : "等待新福袋";
        updateRightSideFloaty(curSniffedTitle, activeRooms, stText);
        sleep(pollMs);
    }
}

// ==================== 7. 进房等待与单房上下滑刷新 ====================

/**
 * 进房后每隔约 1.2 秒检测一次左上角福袋（含图标颜色识别）：
 * 一旦福袋出现立即提前结束等待并点开读取时间！
 */
function waitRoomReadyPatiently(titleStr, activeRooms, W, H, maxWaitSec) {
    let waitTotal = maxWaitSec || storage.get("enterWaitSec", 18);
    let start = Date.now();
    while ((Date.now() - start) < waitTotal * 1000) {
        let elapsed = Math.round((Date.now() - start) / 1000);
        updateRightSideFloaty(titleStr, activeRooms, "等福袋(" + elapsed + "/" + waitTotal + "s)");
        let bag = findTopLeftFudai(W, H);
        if (bag) {
            writeLog("进房 " + elapsed + "s 检测到福袋(" + (bag.tag || "图标") + ")");
            return bag;
        }
        sleep(1100);
    }
    return null;
}

function refreshCurrentRoom(curRoom, activeRooms, W, H, enterWaitSec) {
    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    swipe(sx, Math.floor(H * 0.76), ex, Math.floor(H * 0.20), random(330, 460));
    sleep(random(2800, 4000));
    swipe(ex, Math.floor(H * 0.22), sx, Math.floor(H * 0.78), random(330, 460));
    sleep(random(1500, 2200));

    let sniff = sniffCurrentRoom(W, H, activeRooms);
    if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2 && !isStrictRoomMatch(sniff.rawCleanTitle, curRoom)) {
        writeLog("上下滑后位置偏移，从关注列表精准重进: " + curRoom.name);
        switchByCloseToLiveList(curRoom, activeRooms, W, H);
    }

    waitRoomReadyPatiently(curRoom.name, activeRooms, W, H, enterWaitSec);
}

// ==================== 8. 三重混合福袋识别引擎（节点 + 宽松OCR + 粉紫福袋图标颜色） ====================

/**
 * 解析文本中可能存在的倒计时秒数：
 * 1. 支持标准格式 "01:18"、"03 : 09"；
 * 2. 支持图2中因背景“3重补贴”大字干扰导致漏掉冒号的四位数字（如 "0118"、"30118" -> 01分18秒 = 78秒）！
 */
function parseFlexibleCountdownSec(txt) {
    if (!txt) return 0;
    let s = String(txt).trim();

    // 1. 标准带冒号格式
    let m1 = s.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
    if (m1) {
        let mm = parseInt(m1[1]);
        let ss = parseInt(m1[2]);
        if (mm <= 20 && ss < 60) return mm * 60 + ss;
    }

    // 2. 漏掉冒号的 4 位倒计时数字（分钟为 00~14，秒数为 00~59，如 "0118"、"0427"）
    let m2 = s.match(/(?:^|\D)(0\d|1[0-4])([0-5]\d)(?:\D|$)/);
    if (m2) {
        let mm = parseInt(m2[1]);
        let ss = parseInt(m2[2]);
        let total = mm * 60 + ss;
        // 排除 "240.4"、"1087" 等常见价格或人数，倒计时通常在 00:05 ~ 14:59 之间
        if (total >= 5 && total <= 900) return total;
    }
    return 0;
}

/**
 * 第三重识别：利用 OpenCV 颜色匹配寻找左上角“超级福袋”特有的粉紫色/洋红色图标袋身！
 * 实机图2中，福袋位于 (X: 14%~21% W, Y: 13%~16.5% H)，袋身颜色为高饱和度粉紫色 (#F462C2 / #FF77D4 / #E056CA)，
 * 而背景海报是大红色与橙黄色，完全没有这种粉紫色！
 */
function findFudaiIconByColor(W, H) {
    if (!storage.get("colorIconDetect", true)) return null;
    try {
        let screen = captureScreen();
        if (!screen) return null;

        // 严格限定在左上角挂件行（横向 2% ~ 50% W，纵向 12.2% ~ 16.8% H），避开上方 6% 处的粉色粉丝团爱心
        let regX = Math.floor(W * 0.02);
        let regY = Math.floor(H * 0.122);
        let regW = Math.floor(W * 0.48);
        let regH = Math.floor(H * 0.046);

        // 寻找超级福袋标志性的粉紫/浅洋红袋身颜色簇（要求自身周围 12 像素内同时存在粉紫袋身与浅粉蝴蝶结高光）
        let pt = images.findMultiColors(
            screen,
            "#F264C3",
            [
                [6, 4, "#EB58B8"],
                [-5, 6, "#F778CE"],
                [0, -6, "#FF9CE0"]
            ],
            {
                region: [regX, regY, regW, regH],
                threshold: 38
            }
        );

        if (pt) {
            return { x: pt.x, y: pt.y + 5, remainSec: 0, tag: "粉紫图标" };
        }
    } catch (e) {}
    return null;
}

/**
 * 综合扫描左上角福袋（节点 + 分块宽松OCR + 粉紫色图标特征兜底）
 */
function findTopLeftFudai(W, H) {
    let roiL = 0;
    let roiT = Math.floor(H * 0.09);
    let roiW = Math.floor(W * 0.55);
    let roiH = Math.floor(H * 0.12);

    // 1. 第一重：无障碍节点查找
    let fullLineReg = /.*(\d{1,2})\s*[:：]\s*(\d{2}).*/;
    let node = descMatches(fullLineReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(150) ||
               textMatches(fullLineReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(150);
    if (node) {
        let b = node.bounds();
        let txt = node.desc() || node.text() || "";
        let sec = parseFlexibleCountdownSec(txt);
        if (sec > 3) {
            return { x: b.centerX(), y: b.centerY() - 18, remainSec: sec, tag: "节点时间" };
        }
    }

    let kwNode = descContains("福袋").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(120) ||
                 descContains("待参与").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(120) ||
                 descContains("已参与").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(120);
    if (kwNode) {
        let b = kwNode.bounds();
        return { x: b.centerX(), y: b.centerY() - 15, remainSec: 0, tag: "节点文字" };
    }

    // 2. 第二重：分块宽松 OCR（支持识别标准时间、漏冒号4位时间、以及“待参与/已参与/参与”）
    let bandTop = Math.floor(H * 0.115);
    let bandHeight = Math.floor(H * 0.075);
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
            let sec = parseFlexibleCountdownSec(t);
            if (sec > 3) {
                return {
                    x: item.bounds.centerX() + box.left,
                    y: item.bounds.centerY() + bandTop - 18,
                    remainSec: sec,
                    tag: "OCR:" + sec + "s"
                };
            }
            if (t.indexOf("待参") !== -1 || t.indexOf("已参") !== -1 || t.indexOf("参与") !== -1 || t.indexOf("福袋") !== -1) {
                statusFallback = {
                    x: item.bounds.centerX() + box.left,
                    y: item.bounds.centerY() + bandTop - 18,
                    remainSec: 0,
                    tag: "OCR:" + t
                };
            }
        }
    }

    if (statusFallback) return statusFallback;

    // 3. 第三重：若文字被图2中的“3重补贴”巨型海报字干扰导致OCR未读出，使用超级福袋粉紫色图标特征定位！
    return findFudaiIconByColor(W, H);
}

// ==================== 9. 关注列表先回顶再下翻找房（解决滑到底部卡死） ====================

/**
 * 方式1：退回“正在直播”关注列表 -> 先滑回最顶部 -> 再从顶往下逐屏寻找目标直播间；
 * 若遇到“暂时没有更多了”立即停止下滑！
 */
function switchByCloseToLiveList(targetRoom, activeRooms, W, H) {
    if (!safeExitRoomToLiveList(W, H)) {
        return false;
    }

    // 【核心修复】：每次在列表找房前，先快速滑回列表最顶部！
    scrollLiveListToTop(W, H);

    for (let page = 0; page < 6; page++) {
        dismissUnexpectedPopups(W, H);

        // 扫描前临时隐藏右侧悬浮窗，确保右边一列店名100%不被遮挡
        setFloatyVisible(false);
        let listTop = Math.floor(H * 0.14);
        let listHeight = Math.floor(H * 0.76);
        let res = recognizeRegion(0, listTop, W, listHeight);
        setFloatyVisible(true);

        for (let i = 0; i < res.length; i++) {
            let item = res[i];
            if (isStrictRoomMatch(item.text, targetRoom)) {
                let tx = item.bounds.centerX();
                let ty = item.bounds.centerY() + listTop - 65;
                writeLog("列表第" + (page + 1) + "屏找到: " + targetRoom.name);
                safeClick(tx, ty, 10);
                sleep(random(1800, 2500));

                if (!isOnLiveListPage(W, H)) {
                    targetRoom.failEnterCount = 0;
                    targetRoom.wrongRoomStrikes = 0;
                    return true;
                }
            }
        }

        // 检查是否已经滑到了最底部（出现“暂时没有更多了”）
        if (isLiveListAtBottom(W, H)) {
            writeLog("已滑到列表最底部(暂时没有更多了)，未见: " + targetRoom.name);
            break;
        }

        writeLog("列表第" + (page + 1) + "屏未见[" + targetRoom.name + "]，往下翻找...");
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.75), Math.floor(W * 0.5), Math.floor(H * 0.26), random(380, 520));
        sleep(random(1500, 2100));
    }

    targetRoom.failEnterCount = (targetRoom.failEnterCount || 0) + 1;
    // 若从顶到底完整扫了 2 轮都没找到该直播间，说明主播已下播，标记为已下播防止死循环
    if (targetRoom.failEnterCount >= 2) {
        targetRoom.isLive = false;
        writeLog(targetRoom.name + " 全列表未找到，标记为已下播");
    }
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

function probeNewRoomForTargetPrize(W, H, sniffInfo, activeRooms, enterWaitSec) {
    let rawTitle = sniffInfo.rawCleanTitle || "";
    if (!rawTitle || rawTitle.length < 2) {
        sleep(1200);
        let retrySniff = sniffCurrentRoom(W, H, activeRooms);
        rawTitle = retrySniff.rawCleanTitle || "";
    }

    if (isInTempBlacklist(rawTitle)) {
        writeLog("[" + rawTitle + "]在临时跳过名单中，切下一间");
        return { addedIdx: -1 };
    }

    let topBag = findTopLeftFudai(W, H);
    if (!topBag) {
        topBag = waitRoomReadyPatiently(rawTitle || "新直播间", activeRooms, W, H, enterWaitSec);
    }

    if (!topBag) {
        writeLog("已等满 " + enterWaitSec + "s 仍无福袋，跳过[" + (rawTitle || "当前房") + "]");
        addTempBlacklist(rawTitle, 12);
        return { addedIdx: -1 };
    }

    if (!rawTitle || rawTitle.length < 2) {
        let s2 = sniffCurrentRoom(W, H, activeRooms);
        rawTitle = s2.rawCleanTitle || "";
    }

    safeClick(topBag.x, topBag.y, 6);
    let popTop = Math.floor(H * 0.48);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.48));
    if (!res || res.length === 0) {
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

    let roomName = rawTitle ? rawTitle.slice(0, 9) : ("目标店" + (activeRooms.length + 1));
    let keyPrefix = extractPureBrandKey(rawTitle) || roomName.slice(0, 3);
    let newRoom = createRoomEntry(activeRooms.length, roomName, keyPrefix + "*");
    if (parsedSec > 0) newRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
    newRoom.inspectedBagId = computeBagId(newRoom.name, newRoom.currentBagEndAt);

    activeRooms.push(newRoom);
    writeLog("🎯 模式A纳入目标直播间: " + roomName);

    if (parsedSec > 0 && parsedSec <= newRoom.targetJoinSec) {
        inspectAndJoinInsidePopup(W, H, newRoom);
    } else {
        safeClick(W * 0.5, H * 0.25, 12);
    }
    return { addedIdx: activeRooms.length - 1 };
}

function enterUnexploredRoomFromList(activeRooms, W, H) {
    if (!safeExitRoomToLiveList(W, H)) {
        return false;
    }

    // 先滑回列表最顶部，再从上往下找未探索过的直播间
    scrollLiveListToTop(W, H);

    for (let page = 0; page < 5; page++) {
        dismissUnexpectedPopups(W, H);

        setFloatyVisible(false);
        let listTop = Math.floor(H * 0.14);
        let res = recognizeRegion(0, listTop, W, Math.floor(H * 0.76));
        setFloatyVisible(true);

        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text.replace(/\s+/g, "");
            if (txt.length < 3 || txt.indexOf("正在直") !== -1 || txt.indexOf("直播中") !== -1 ||
                txt.indexOf("卖货") !== -1 || txt.indexOf("没有更多") !== -1) continue;
            let isShop = (txt.indexOf("店") !== -1 || txt.indexOf("旗舰") !== -1 || txt.indexOf("专卖") !== -1 ||
                          txt.indexOf("钓") !== -1 || txt.indexOf("渔") !== -1 || txt.indexOf("官方") !== -1 ||
                          txt.indexOf("汉鼎") !== -1 || txt.indexOf("沃鼎") !== -1 || txt.indexOf("光威") !== -1 ||
                          txt.indexOf("具") !== -1);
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
            sleep(random(1600, 2300));
            return true;
        }

        if (isLiveListAtBottom(W, H)) {
            writeLog("模式A列表已滑到底部，回顶重试");
            break;
        }

        swipe(Math.floor(W * 0.5), Math.floor(H * 0.75), Math.floor(W * 0.5), Math.floor(H * 0.25), random(380, 500));
        sleep(1600);
    }
    return false;
}

// ==================== 10. 弹窗内奖品过滤、45~60s压哨报名与二次开窗核验 ====================

function checkIsTargetPrize(prizeText) {
    if (!prizeText) return true;
    let whiteArr = storage.get("prizeWhiteWords", "钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿,钓杆,鱼杆,综合杆,单杆").split(/[,，]/).map(s => s.trim()).filter(s => s);
    let blackArr = storage.get("prizeBlackWords", "竿包,杆包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞").split(/[,，]/).map(s => s.trim()).filter(s => s);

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

    // 如果刚才是通过颜色点进来的但实际上没点出福袋弹窗（比如点到了背景），直接返回不误判
    if (fullPopupText.indexOf("福袋") === -1 && fullPopupText.indexOf("后开奖") === -1 &&
        fullPopupText.indexOf("发表评论") === -1 && fullPopupText.indexOf("任务已完成") === -1 &&
        fullPopupText.indexOf("请勿离开") === -1) {
        return;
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
        writeLog("已记录时间 " + remainSec + "s (定于 " + curRoom.targetJoinSec + "s 压哨)，收起弹窗");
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

function moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, curIdx, W, H, enterWaitSec) {
    if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
        discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec);
        return;
    }
    if (activeRooms.length > 0) {
        let nextIdx = pickBestRoomByCountdown(activeRooms, curIdx);
        if (nextIdx === -1) nextIdx = 0;
        if (switchRoomDispatcher(activeRooms[nextIdx], activeRooms, W, H)) {
            activeRooms[nextIdx].lastEnterAt = Date.now();
            waitRoomReadyPatiently(activeRooms[nextIdx].name, activeRooms, W, H, enterWaitSec);
        }
    } else {
        discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec);
    }
}

function discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec) {
    let method = storage.get("switchMethod", "list");
    if (method === "swipe") {
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(330, 480));
        sleep(random(1800, 2500));
        waitRoomReadyPatiently("滑动探新房", activeRooms, W, H, enterWaitSec);
    } else {
        if (enterUnexploredRoomFromList(activeRooms, W, H)) {
            waitRoomReadyPatiently("列表探新房", activeRooms, W, H, enterWaitSec);
        }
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
        if (!r.isLive || r.failEnterCount >= 2 || r.isBadPrize) continue;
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
        if (!r.isLive || r.failEnterCount >= 2) continue;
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
