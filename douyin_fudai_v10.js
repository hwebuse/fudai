"ui";

/**
 * 抖音鱼竿/通用多直播间福袋助手 v10.0
 *
 * 本版针对实机图(15:53截图)的核心修复与升级：
 * 1. [悬浮窗直接集成“暂停/继续”与“结束”按钮]
 *    - 无需切换App，直接在抖音画面右侧悬浮窗点击【暂停】即可随时暂停挂机，点击【继续】恢复，点击【结束】直接退出。
 * 2. [进房0.8秒极速读取左上角直播间名称]
 *    - 彻底修复进房后长时间显示“当前:列表探新房”的问题，进房瞬间立即OCR读取左上角真实店名并实时刷新。
 * 3. [彻底修复模式A重复添加同一家店(1.汉鼎户外、2.汉鼎户外、3.汉鼎户外)及不切房的问题]
 *    - 列表扫描新增“同列垂直卡片聚类”，将卡片上的店名(汉鼎户外旗舰店)与下方直播标题(汉鼎1号七代极轻)合并判定，
 *      彻底杜绝把同一卡片的第二行标题当成新店反复点进去；
 *    - 入列前严格执行同名/同特征去重，绝不重复添加同一家店；
 *    - 修复 remSec===0 时不触发拓新的漏洞：只要队列未满 N 个且当前房不在压哨锁定期，探测完立即切去寻找下一家！
 */

let storage = storages.create("fishing_rod_fudai_v100");

// 默认预设的 6 个固定直播间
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
            <text text="抖音多直播间福袋助手 v10.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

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

            {/* 二、检测间隔、粉丝团开关、压哨报名、奖品过滤与切房设置 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、检测间隔、粉丝团、压哨报名与切房刷新设置" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    
                    <horizontal gravity="center_vertical">
                        <text text="平时检测间隔：" textSize="12sp" w="95dp"/>
                        <input id="pollMinSec" inputType="number" text="{{storage.get('pollMinSec', '2')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="pollMaxSec" inputType="number" text="{{storage.get('pollMaxSec', '4')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (建议2~4s或4~5s)" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="进房最长等待：" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec', '15')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (出福袋即刻提前操作)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="压哨报名区间：" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '45')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '60')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒随机报名" textSize="12sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="autoJoinFanClubToggle" text="允许自动点击“加入粉丝团/购物粉丝团”(可能消耗1抖币)" checked="{{storage.get('autoJoinFanClub', false)}}" textSize="12sp" margin="0 2"/>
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
                    <Switch id="switchRoomToggle" text="开启多直播间智能切换 (自动探查各房时间，谁快抽守谁)" checked="{{storage.get('switchRoom', true)}}" textSize="12sp" margin="0 2"/>

                    <text text="当福袋结束后新福袋卡住不显示时 (刷新方式)：" textSize="12sp" textColor="#0055AA" marginTop="4"/>
                    <radiogroup id="stuckRefreshGroup" orientation="vertical">
                        <radio id="stuckSwipe" text="刷新A：上下滑动到另一直播间再滑回来 (速度快，推荐)" checked="{{storage.get('stuckRefreshMethod', 'swipe') === 'swipe'}}" textSize="12sp"/>
                        <radio id="stuckReenter" text="刷新B：点右上角X关闭后从关注列表重新进入" checked="{{storage.get('stuckRefreshMethod', 'swipe') === 'reenter'}}" textSize="12sp"/>
                    </radiogroup>

                    <text text="平时切换直播间方式：" textSize="12sp" textColor="#444444" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="vertical">
                        <radio id="methodCloseList" text="切房1：点右上角X从关注“正在直播”列表进 (分列精准识别)" checked="{{storage.get('switchMethod', 'list') === 'list'}}" textSize="12sp"/>
                        <radio id="methodSwipeStream" text="切房2：在直播间内直接上下滑动切换 (按关注列表顺序)" checked="{{storage.get('switchMethod', 'list') === 'swipe'}}" textSize="12sp"/>
                    </radiogroup>
                    <horizontal gravity="center_vertical">
                        <text text="单次最多滑动：" textSize="12sp" w="95dp"/>
                        <input id="maxSwipeCount" inputType="number" text="{{storage.get('maxSwipeCount', '6')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="个直播间 | 无福袋超时：" textSize="12sp"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin', '15')}}" w="45dp" textSize="12sp" gravity="center"/>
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

// ==================== 2. 全局状态、暂停控制与资源安全回收 ====================
let workThread = null;
let floatWindow = null;
let ocrEngine = null;
let isPaused = false;
let tempSkipBlacklist = {}; // 记录非目标或无福袋的品牌特征词 -> 过期时间戳

let lastBurstBaseX = -1;
let lastBurstBaseY = -1;
let lastBurstZoneIdx = -1;
let lastBurstTimeAt = 0;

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
    isPaused = false;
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

// 当用户点击悬浮窗上的【暂停】按钮时，工作线程在此安全挂起，不执行任何点击与滑动
function waitIfPaused() {
    while (isPaused) {
        sleep(400);
    }
}

function sleepWithPauseCheck(ms) {
    let step = 400;
    let waited = 0;
    while (waited < ms) {
        waitIfPaused();
        let s = Math.min(step, ms - waited);
        sleep(s);
        waited += s;
    }
}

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

    let pMin = parseInt(ui.pollMinSec.text().trim()) || 2;
    let pMax = parseInt(ui.pollMaxSec.text().trim()) || 4;
    if (pMin > pMax) { let t = pMin; pMin = pMax; pMax = t; }
    storage.put("pollMinSec", Math.max(1, pMin));
    storage.put("pollMaxSec", Math.max(2, pMax));

    let waitS = parseInt(ui.enterWaitSec.text().trim()) || 15;
    storage.put("enterWaitSec", Math.max(6, Math.min(35, waitS)));

    let minS = parseInt(ui.joinMinSec.text().trim()) || 45;
    let maxS = parseInt(ui.joinMaxSec.text().trim()) || 60;
    if (minS > maxS) { let tmp = minS; minS = maxS; maxS = tmp; }

    storage.put("joinMinSec", minS);
    storage.put("joinMaxSec", maxS);
    storage.put("autoJoinFanClub", ui.autoJoinFanClubToggle.isChecked());
    storage.put("onlyTargetPrize", ui.onlyTargetPrizeToggle.isChecked());
    storage.put("prizeWhiteWords", ui.prizeWhiteWords.text().trim());
    storage.put("prizeBlackWords", ui.prizeBlackWords.text().trim());
    storage.put("colorIconDetect", ui.colorIconDetectToggle.isChecked());
    storage.put("reopenVerify", ui.reopenVerifyToggle.isChecked());
    storage.put("switchRoom", ui.switchRoomToggle.isChecked());
    storage.put("stuckRefreshMethod", ui.stuckReenter.isChecked() ? "reenter" : "swipe");
    storage.put("switchMethod", ui.methodSwipeStream.isChecked() ? "swipe" : "list");
    storage.put("maxSwipeCount", parseInt(ui.maxSwipeCount.text().trim()) || 6);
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

    isPaused = false;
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
            sleep(1500);
            runPatrolEngine();
        } catch (err) {
            writeLog("运行终止: " + err);
        } finally {
            cleanupResources();
        }
    });
});

// ==================== 3. 带【暂停/继续】与【结束】按钮的紧凑型右侧悬浮窗 ====================

function initCompactRightFloaty() {
    floatWindow = floaty.rawWindow(
        <frame id="fwRoot" bg="#CC000000" padding="5 4" cornerRadius="6dp">
            <vertical w="142dp" margin="0" padding="0">
                <horizontal gravity="center_vertical" margin="0" padding="0">
                    <text text="当前:" textColor="#BBBBBB" textSize="9.5sp" includeFontPadding="false"/>
                    <text id="fwCurName" text="识别中..." textColor="#00FF7F" textSize="10sp" textStyle="bold" maxLines="1" ellipsize="end" marginLeft="2dp" includeFontPadding="false"/>
                </horizontal>
                <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>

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

                {/* 悬浮窗底部直接集成【暂停/继续】与【结束】按钮 */}
                <horizontal gravity="center_vertical" marginTop="3dp">
                    <text id="fwPauseBtn" text="暂停" bg="#E68A00" textColor="#FFFFFF" textSize="9.5sp" textStyle="bold" gravity="center" padding="0 3dp" w="0dp" layout_weight="1" marginRight="3dp"/>
                    <text id="fwStopBtn" text="结束" bg="#D93025" textColor="#FFFFFF" textSize="9.5sp" textStyle="bold" gravity="center" padding="0 3dp" w="0dp" layout_weight="1" marginLeft="3dp"/>
                </horizontal>
            </vertical>
        </frame>
    );
    floatWindow.setPosition(Math.floor(device.width * 0.60), Math.floor(device.height * 0.20));
    // 开启触控以响应【暂停】与【结束】按钮点击（脚本自身执行屏幕点击时会自动瞬时穿透）
    floatWindow.setTouchable(true);

    floatWindow.fwPauseBtn.on("click", () => {
        isPaused = !isPaused;
        ui.run(() => {
            if (!floatWindow) return;
            if (isPaused) {
                floatWindow.fwPauseBtn.setText("继续");
                floatWindow.fwPauseBtn.attr("bg", "#1E8E3E");
                floatWindow.fwBottomStat.setText("已暂停(点继续恢复)");
            } else {
                floatWindow.fwPauseBtn.setText("暂停");
                floatWindow.fwPauseBtn.attr("bg", "#E68A00");
                floatWindow.fwBottomStat.setText("已恢复运行...");
            }
        });
        toast(isPaused ? "脚本已暂停，可自由操作手机" : "脚本已继续运行");
    });

    floatWindow.fwStopBtn.on("click", () => {
        toast("正在结束脚本...");
        threads.start(function () {
            cleanupResources();
            writeLog("已通过悬浮窗结束脚本");
        });
    });
}

function setFloatyVisible(visible) {
    if (!floatWindow) return;
    ui.run(() => {
        try {
            if (floatWindow && floatWindow.fwRoot) {
                floatWindow.fwRoot.setVisibility(visible ? 0 : 4);
                floatWindow.setTouchable(visible);
            }
        } catch (e) {}
    });
    sleep(100);
}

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

            let statusSecondLine = "   待巡查";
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
            } else if (r.lastCheckedAt > 0) {
                statusSecondLine = "   暂无福袋";
            }

            itemTexts.push((i + 1) + "." + fullName + "\n" + statusSecondLine);
        }
    }

    let joinCount = storage.get("joinCount", 0);
    let bottomText = isPaused ? "已暂停(点继续恢复)" : ("已抢:" + joinCount + "次 | " + (actionStatus || "监控中"));

    ui.run(() => {
        if (!floatWindow) return;
        if (curSniffedTitle) {
            floatWindow.fwCurName.setText(curSniffedTitle);
        }
        floatWindow.fwBottomStat.setText(bottomText);

        let itemViews = [
            floatWindow.fwItem0, floatWindow.fwItem1, floatWindow.fwItem2, floatWindow.fwItem3,
            floatWindow.fwItem4, floatWindow.fwItem5, floatWindow.fwItem6, floatWindow.fwItem7
        ];
        for (let idx = 0; idx < 8; idx++) {
            if (idx < itemTexts.length) {
                itemViews[idx].setText(itemTexts[idx]);
                itemViews[idx].setVisibility(0);
            } else {
                itemViews[idx].setText("");
                itemViews[idx].setVisibility(8);
            }
        }
    });
}

// ==================== 4. OCR 引擎与穿透式安全点击 ====================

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

/**
 * 穿透式安全点击：
 * 点击前检查是否暂停；若落点靠近右侧悬浮窗区域，瞬时关闭悬浮窗触控 80ms 完成穿透点击后再恢复
 */
function safeClick(x, y, customMaxOffset) {
    waitIfPaused();
    let maxOff = customMaxOffset || 12;
    let minOff = Math.min(5, maxOff);
    let ox = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let oy = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let tx = Math.max(10, Math.min(device.width - 10, Math.floor(x + ox)));
    let ty = Math.max(10, Math.min(device.height - 10, Math.floor(y + oy)));

    let nearFloaty = (tx > device.width * 0.52 && ty > device.height * 0.15 && ty < device.height * 0.55);
    if (nearFloaty && floatWindow) {
        try { floatWindow.setTouchable(false); } catch (e) {}
        sleep(60);
    }

    press(tx, ty, random(45, 95));

    if (nearFloaty && floatWindow) {
        sleep(60);
        try { floatWindow.setTouchable(true); } catch (e) {}
    }

    sleepWithPauseCheck(random(1300, 2600));
}

// 收起底部半屏福袋弹窗专用点击：点在屏幕左中偏上空白处 (X: 30% W, Y: 24% H)，彻底避开右侧悬浮窗
function closeBottomPopupSafely(W, H) {
    safeClick(Math.floor(W * 0.30), Math.floor(H * 0.24), 10);
}

function humanBurstLike() {
    waitIfPaused();
    if (!storage.get("randomLike", true)) return;
    if (Date.now() - lastBurstTimeAt < 10000) return;
    if (random(1, 100) > 45) return;

    let W = device.width;
    let H = device.height;
    if (isOnLiveListPage(W, H)) return;

    lastBurstTimeAt = Date.now();

    // 限定在主播区左中侧安全范围 (X: 30%~54% W)，彻底避开右侧 60% W 处的悬浮窗
    let zones = [
        { xMin: 0.30, xMax: 0.41, yMin: 0.36, yMax: 0.44 },
        { xMin: 0.43, xMax: 0.54, yMin: 0.36, yMax: 0.44 },
        { xMin: 0.35, xMax: 0.48, yMin: 0.45, yMax: 0.52 },
        { xMin: 0.30, xMax: 0.41, yMin: 0.52, yMax: 0.60 },
        { xMin: 0.43, xMax: 0.54, yMin: 0.52, yMax: 0.60 }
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
        waitIfPaused();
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
    sleepWithPauseCheck(random(800, 1500));
}

// ==================== 5. 列表顶部/底部判定、去重匹配与极速店名读取 ====================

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
    if (textContains("正在直播").findOne(200) ||
        textContains("暂时没有更多了").findOne(120) ||
        textContains("直播中").boundsInside(0, 0, Math.floor(W * 0.45), Math.floor(H * 0.20)).findOne(150)) {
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

function isLiveListAtTop(W, H) {
    let node = textContains("直播中").boundsInside(0, Math.floor(H * 0.08), Math.floor(W * 0.40), Math.floor(H * 0.165)).findOne(150) ||
               descContains("直播中").boundsInside(0, Math.floor(H * 0.08), Math.floor(W * 0.40), Math.floor(H * 0.165)).findOne(120);
    if (node) return true;

    let topRes = recognizeRegion(0, Math.floor(H * 0.09), Math.floor(W * 0.35), Math.floor(H * 0.065));
    for (let i = 0; i < topRes.length; i++) {
        let t = topRes[i].text;
        if (t.indexOf("直播中") !== -1 || t.indexOf("直播") !== -1) {
            return true;
        }
    }
    return false;
}

function isLiveListAtBottom(W, H) {
    if (textContains("暂时没有更多了").findOne(150) || descContains("暂时没有更多了").findOne(120)) {
        return true;
    }
    let botRes = recognizeRegion(Math.floor(W * 0.25), Math.floor(H * 0.86), Math.floor(W * 0.50), Math.floor(H * 0.12));
    for (let i = 0; i < botRes.length; i++) {
        if (botRes[i].text.indexOf("没有更多") !== -1 || botRes[i].text.indexOf("暂时没有") !== -1) {
            return true;
        }
    }
    return false;
}

function scrollLiveListToTopGentle(W, H) {
    if (isLiveListAtTop(W, H)) {
        return;
    }
    writeLog("已到底部，温和滑回列表顶部(防刷新)...");
    for (let i = 0; i < 5; i++) {
        waitIfPaused();
        if (isLiveListAtTop(W, H)) {
            writeLog("已看到左上角[直播中]，到达顶部停止");
            break;
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.35), Math.floor(W * 0.5), Math.floor(H * 0.72), 550);
        sleepWithPauseCheck(900);
    }
}

function safeExitRoomToLiveList(W, H) {
    waitIfPaused();
    if (isOnLiveListPage(W, H)) {
        return true;
    }
    safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
    sleepWithPauseCheck(random(1200, 1800));

    if (!isOnLiveListPage(W, H)) {
        back();
        sleepWithPauseCheck(random(1300, 1900));
    }
    dismissUnexpectedPopups(W, H);
    return isOnLiveListPage(W, H);
}

/**
 * 严格房间匹配函数（同时用于模式A与模式B）：
 * 彻底区分“汉鼎官方”与“汉鼎户外”，并支持模式A提取的店名特征匹配
 */
function isStrictRoomMatch(candidateText, roomObj) {
    if (!candidateText || !roomObj) return false;
    let cleanCand = String(candidateText).replace(/\s+/g, "");
    if (cleanCand.length < 2) return false;

    // 互斥保护：只要一方有“户外”而另一方没有，且同属汉鼎，绝不混用
    if (roomObj.name.indexOf("户外") === -1 && cleanCand.indexOf("户外") !== -1) {
        return false;
    }
    if (roomObj.name.indexOf("户外") !== -1 && cleanCand.indexOf("户外") === -1 && cleanCand.indexOf("官方") !== -1) {
        return false;
    }

    if (roomObj.name.indexOf("汉鼎") !== -1 && roomObj.name.indexOf("官方") !== -1) {
        if (cleanCand.indexOf("汉鼎抖音旗舰") !== -1 || cleanCand.indexOf("汉鼎官方") !== -1) {
            return true;
        }
    }

    let effectiveKey = sanitizeMatchKey(roomObj.name, roomObj.matchKey);
    let parts = effectiveKey.split("*").map(s => s.trim()).filter(s => s.length > 0);
    if (parts.length === 0) return false;

    let searchPos = 0;
    for (let i = 0; i < parts.length; i++) {
        let token = parts[i];
        let foundIdx = cleanCand.indexOf(token, searchPos);
        if (foundIdx === -1) return false;
        searchPos = foundIdx + token.length;
    }
    return true;
}

/**
 * 【修复模式A重复添加同一家店的核心函数】：
 * 构建区分度极高的店铺唯一标识Key（保留“汉鼎官方”、“汉鼎户外”、“沃鼎官方”前4个字，绝不把“汉鼎户外”削成“汉鼎”）
 */
function extractDistinctShopKey(rawTitle) {
    if (!rawTitle) return "";
    let s = String(rawTitle)
        .replace(/旗舰店|专卖店|专营店|官方店|直播间|正在直播|直播中|关注的店|互关|关注|抖音|卖货/g, "")
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    if (s.length < 2) return "";
    return s.slice(0, 4);
}

/**
 * 检查某个候选店名是否已经存在于 activeRooms 队列中（防止 1.汉鼎户外、2.汉鼎户外、3.汉鼎户外 重复入列）
 */
function findExistingRoomIndex(candidateName, activeRooms) {
    if (!candidateName) return -1;
    let candKey = extractDistinctShopKey(candidateName);
    for (let i = 0; i < activeRooms.length; i++) {
        let r = activeRooms[i];
        let rKey = extractDistinctShopKey(r.name);
        if (r.name === candidateName) return i;
        if (candKey.length >= 2 && rKey.length >= 2 && (candKey === rKey || r.name.indexOf(candKey) !== -1 || candidateName.indexOf(rKey) !== -1)) {
            // 额外检查“汉鼎官方”与“汉鼎户外”不可視為同一家
            if ((r.name.indexOf("户外") !== -1) !== (candidateName.indexOf("户外") !== -1)) {
                continue;
            }
            return i;
        }
        if (isStrictRoomMatch(candidateName, r)) return i;
    }
    return -1;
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
        lastCheckedAt: 0,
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

function addTempBlacklist(rawTitle, minutes) {
    let shopKey = extractDistinctShopKey(rawTitle);
    if (shopKey.length >= 2) {
        tempSkipBlacklist[shopKey] = Date.now() + minutes * 60 * 1000;
        writeLog("暂跳过[" + shopKey + "] " + minutes + "分");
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
 * 极速读取直播间左上角第一行店名（进房0.8秒内即可读出）：
 * 优先使用毫秒级无障碍节点读取左上角 TextView (X: 12%~46% W, Y: 3.8%~7.2% H)，再辅以局部 OCR
 */
function sniffCurrentRoom(W, H, activeRooms) {
    if (textContains("正在直播").findOne(100) || textContains("暂时没有更多了").findOne(80)) {
        return { isListPage: true, matchedIdx: -1, displayTitle: "正在直播列表", rawCleanTitle: "" };
    }

    let cleanName = "";

    // 1. 优先毫秒级读取左上角无障碍文本节点（速度仅需 10~30ms，比纯OCR快5倍）
    let nodes = className("android.widget.TextView").boundsInside(Math.floor(W * 0.12), Math.floor(H * 0.036), Math.floor(W * 0.48), Math.floor(H * 0.072)).find();
    for (let i = 0; i < nodes.length; i++) {
        let nt = (nodes[i].text() || "").trim();
        if (nt.indexOf("抖音旗舰") !== -1 || nt.indexOf("关注的店") !== -1 || nt.indexOf("口碑") !== -1 ||
            nt.indexOf("涨粉") !== -1 || nt.indexOf("销量") !== -1 || nt.indexOf("搜过") !== -1 ||
            nt.indexOf("好评") !== -1 || nt.indexOf("服务") !== -1) {
            continue;
        }
        nt = nt.replace(/关注的店|互关|\+关注|关注|抖音旗舰|正在直播/g, "").replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
        nt = nt.replace(/^[A-Za-z0-9](?=[\u4e00-\u9fa5])/, "").replace(/旗舰店直$/, "旗舰店");
        if (nt.length >= 3) {
            cleanName = nt;
            break;
        }
    }

    // 2. 若无障碍节点被隐藏，使用精准单行小框 OCR (耗时约 80ms)
    if (cleanName.length < 3) {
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
                t.indexOf("涨粉") !== -1 || t.indexOf("好评") !== -1 || t.indexOf("服务") !== -1 ||
                t.indexOf("正在直") !== -1) {
                continue;
            }
            titleParts.push(t);
        }
        let combinedTitle = titleParts.join("").replace(/\s+/g, "");
        combinedTitle = combinedTitle.replace(/关注的店|互关|已关注|\+关注|关注|抖音旗舰|正在直播|正在直|直播中/g, "");
        cleanName = combinedTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
        cleanName = cleanName.replace(/^[A-Za-z0-9](?=[\u4e00-\u9fa5])/, "").replace(/旗舰店直$/, "旗舰店");
    }

    // 核对是否匹配已激活队列中的某个直播间
    if (cleanName.length >= 2) {
        let existIdx = findExistingRoomIndex(cleanName, activeRooms);
        if (existIdx !== -1) {
            return { isListPage: false, matchedIdx: existIdx, displayTitle: activeRooms[existIdx].name, rawCleanTitle: cleanName };
        }
    }

    let shortDisplay = cleanName ? (cleanName.length > 9 ? cleanName.slice(0, 9) : cleanName) : "识别店名中..";
    return { isListPage: false, matchedIdx: -1, displayTitle: shortDisplay, rawCleanTitle: cleanName };
}

// ==================== 6. 双模式主调度引擎 ====================

function runPatrolEngine() {
    let W = device.width;
    let H = device.height;
    let isDynamicMode = (storage.get("patrolMode", "fixed") === "dynamic");
    let targetMaxN = isDynamicMode ? storage.get("dynamicMaxN", 6) : 6;
    let enterWaitSec = storage.get("enterWaitSec", 15);
    let activeRooms = initActiveRoomsByMode();
    let curIdx = 0;
    let curSniffedTitle = activeRooms.length > 0 ? activeRooms[0].name : "识别店名中..";

    const SWITCH_COOLDOWN_MS = 12000;
    let lastSwitchAt = 0;
    let lastFoundBagGlobalAt = Date.now();

    if (!isOnLiveListPage(W, H)) {
        waitRoomReadyPatiently("", activeRooms, W, H, enterWaitSec);
    }

    while (true) {
        waitIfPaused();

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

        // 0. 若当前处于“正在直播”关注列表页，立即选房进入
        if (isOnLiveListPage(W, H)) {
            if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
                updateRightSideFloaty("正在直播列表", activeRooms, "搜寻新房(" + activeRooms.length + "/" + targetMaxN + ")");
                let enteredHint = enterUnexploredRoomFromList(activeRooms, W, H);
                if (enteredHint) {
                    waitRoomReadyPatiently(enteredHint, activeRooms, W, H, enterWaitSec);
                } else {
                    sleepWithPauseCheck(2000);
                }
            } else if (activeRooms.length > 0) {
                let bestPick = pickBestRoomByCountdown(activeRooms, -1);
                let targetIdx = bestPick.idx;
                if (targetIdx === -1) {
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
                    targetIdx = anyLiveIdx;
                }
                if (switchByCloseToLiveList(activeRooms[targetIdx], activeRooms, W, H)) {
                    curIdx = targetIdx;
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyPatiently(activeRooms[curIdx].name, activeRooms, W, H, enterWaitSec);
                } else {
                    sleepWithPauseCheck(2000);
                }
            }
            continue;
        }

        // 1. 极速读取直播间左上角第一行真实店名
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.isListPage) {
            continue;
        }
        if (sniff.rawCleanTitle) {
            curSniffedTitle = sniff.displayTitle;
            updateRightSideFloaty(curSniffedTitle, activeRooms, "已识别店名");
        }

        // 2. 处理当前画面与队列的关系
        if (sniff.matchedIdx === -1) {
            if (isDynamicMode) {
                if (activeRooms.length < targetMaxN) {
                    updateRightSideFloaty(curSniffedTitle, activeRooms, "探测福袋中");
                    let probeRes = probeNewRoomForTargetPrize(W, H, sniff, activeRooms, enterWaitSec);
                    if (probeRes.addedIdx !== -1) {
                        lastFoundBagGlobalAt = Date.now();
                        curIdx = probeRes.addedIdx;
                        curSniffedTitle = activeRooms[curIdx].name;
                        activeRooms[curIdx].lastEnterAt = Date.now();
                        activeRooms[curIdx].lastCheckedAt = Date.now();
                        refreshStatUI();
                        // 【核心修复】：模式A刚探测并纳入一个新房间后，如果该房间剩余时间还长(>75s)且队列还没满N个，
                        // 不要留在原地傻等，立即在下一行触发切房去寻找第2、第3...第N个鱼竿直播间！
                        let newRem = activeRooms[curIdx].currentBagEndAt > Date.now()
                            ? Math.round((activeRooms[curIdx].currentBagEndAt - Date.now()) / 1000) : 0;
                        if (activeRooms.length < targetMaxN && !activeRooms[curIdx].isJoined &&
                            (newRem === 0 || newRem > activeRooms[curIdx].targetJoinSec + 25) &&
                            !hasUrgentRoomInQueue(activeRooms)) {
                            writeLog("已记录[" + curSniffedTitle + "](" + newRem + "s)，继续寻找下一个(" + activeRooms.length + "/" + targetMaxN + ")");
                            discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec);
                            lastSwitchAt = Date.now();
                            continue;
                        }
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
                        writeLog("确认非指定房间[" + sniff.rawCleanTitle + "]，重找目标房");
                        updateRightSideFloaty(curSniffedTitle, activeRooms, "非目标房重找");
                        let bestPick = pickBestRoomByCountdown(activeRooms, -1);
                        let targetIdx = bestPick.idx !== -1 ? bestPick.idx : curIdx;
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
            sleepWithPauseCheck(random(3000, 5000));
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

        // 5. 扫描左上角福袋
        updateRightSideFloaty(curSniffedTitle, activeRooms, "检测福袋中");
        let topBag = findTopLeftFudai(W, H);

        if (topBag) {
            lastFoundBagGlobalAt = Date.now();
            curRoom.noBagPolls = 0;
            curRoom.lastCheckedAt = Date.now();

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
                curRoom.lastCheckedAt = Date.now();
                refreshStatUI();
            }
        } else {
            if (curRoom.currentBagEndAt > Date.now() + 3000) {
                curRoom.noBagPolls = 0;
            } else {
                curRoom.noBagPolls += 1;
                resetRoomBagState(curRoom);
                if (curRoom.noBagPolls >= 2) {
                    curRoom.lastCheckedAt = Date.now();
                }
                updateRightSideFloaty(curSniffedTitle, activeRooms, "未见福袋(" + curRoom.noBagPolls + "/3)");
            }
        }

        // 6. 调度决策
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;
        let switchEnabled = storage.get("switchRoom", true);

        // 6.1 压哨锁房保护（已报名或距离压哨不足 22 秒）
        if (curRoom.isLive && !curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= curRoom.targetJoinSec + 22)) {
            humanBurstLike();
            let pollMin = storage.get("pollMinSec", 2) * 1000;
            let pollMax = storage.get("pollMaxSec", 4) * 1000;
            let waitMs = random(pollMin, pollMax);
            let modeStr = curRoom.isJoined ? ("已报锁房:" + remSec + "s") : ("待压哨:" + remSec + "s");
            updateRightSideFloaty(curSniffedTitle, activeRooms, modeStr);
            sleepWithPauseCheck(waitMs);
            continue;
        }

        // 6.2 模式A下：若当前福袋非目标奖品，或连续 3 次无福袋，将该房间移出队列并拉黑15分钟以便换新房间
        if (isDynamicMode && (curRoom.isBadPrize || curRoom.noBagPolls >= 3)) {
            writeLog("移出非目标/无福袋房: " + curRoom.name);
            addTempBlacklist(curRoom.name, 15);
            activeRooms.splice(curIdx, 1);
            curIdx = 0;
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.3 【修复模式A不切房漏洞】：只要队列未满 targetMaxN，且当前房没在压哨锁定期（remSec > 80 或 remSec === 0），立即去搜寻下一个鱼竿直播间！
        if (isDynamicMode && switchEnabled && activeRooms.length < targetMaxN &&
            (remSec > curRoom.targetJoinSec + 25 || (remSec === 0 && curRoom.noBagPolls >= 1)) &&
            !hasUrgentRoomInQueue(activeRooms)) {
            writeLog("模式A继续拓新(" + activeRooms.length + "/" + targetMaxN + ")...");
            discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.4 多房间探查与切换
        let stuckNoBag = (curRoom.noBagPolls >= 3);
        let bestPick = (switchEnabled && activeRooms.length > 1) ? pickBestRoomByCountdown(activeRooms, curIdx) : { idx: -1, reason: "" };
        let cooldownOk = (now - lastSwitchAt >= SWITCH_COOLDOWN_MS);

        let shouldSwitchNow = false;
        if (bestPick.idx !== -1) {
            if (bestPick.reason === "UNCHECKED" && (remSec > curRoom.targetJoinSec + 25 || remSec === 0 || stuckNoBag || curRoom.isBadPrize)) {
                shouldSwitchNow = true;
            } else if (bestPick.reason === "SOONER") {
                shouldSwitchNow = true;
            } else if (curRoom.isBadPrize || stuckNoBag) {
                shouldSwitchNow = true;
            } else if (bestPick.reason === "REPROBE" && (remSec > curRoom.targetJoinSec + 30 || remSec === 0) && cooldownOk) {
                shouldSwitchNow = true;
            }
        }

        if (shouldSwitchNow) {
            if (stuckNoBag) curRoom.noBagPolls = 0;
            let nextRoom = activeRooms[bestPick.idx];
            writeLog("切换[" + bestPick.reason + "] -> " + nextRoom.name);
            updateRightSideFloaty(curSniffedTitle, activeRooms, "切往:" + nextRoom.name);
            if (switchRoomDispatcher(nextRoom, activeRooms, W, H)) {
                curIdx = bestPick.idx;
                lastSwitchAt = Date.now();
                activeRooms[curIdx].lastEnterAt = Date.now();
                waitRoomReadyPatiently(activeRooms[curIdx].name, activeRooms, W, H, enterWaitSec);
            }
            continue;
        } else if (stuckNoBag) {
            curRoom.noBagPolls = 0;
            let stuckMethod = storage.get("stuckRefreshMethod", "swipe");
            writeLog(curRoom.name + " 新福袋未显示，执行[" + (stuckMethod === "swipe" ? "上下滑" : "点X重进") + "]刷新");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "刷新卡福袋图标");
            refreshStuckBagInRoom(curRoom, activeRooms, W, H, enterWaitSec);
            continue;
        }

        // 7. 停留期间执行跨区换位拟人连击点赞
        humanBurstLike();

        // 8. 平时正常监控检测间隔：默认 2~4 秒
        let pMinMs = storage.get("pollMinSec", 2) * 1000;
        let pMaxMs = storage.get("pollMaxSec", 4) * 1000;
        let pollMs = random(pMinMs, pMaxMs);
        let stText = remSec > 0 ? ("正常监控(" + remSec + "s)") : "等待新福袋";
        updateRightSideFloaty(curSniffedTitle, activeRooms, stText);
        sleepWithPauseCheck(pollMs);
    }
}

// ==================== 7. 进房实时读店名与等待福袋加载 ====================

/**
 * 【修复进房一直显示“当前:列表探新房”】：
 * 进房等待福袋期间，第 1 秒立即调用 sniffCurrentRoom 读取左上角真实店名并更新到悬浮窗！
 */
function waitRoomReadyPatiently(hintTitle, activeRooms, W, H, maxWaitSec) {
    let waitTotal = maxWaitSec || storage.get("enterWaitSec", 15);
    let start = Date.now();
    let displayTitle = hintTitle || "识别中..";

    while ((Date.now() - start) < waitTotal * 1000) {
        waitIfPaused();
        // 实时读取左上角真实店名，一旦读出立即覆盖临时提示词
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2) {
            displayTitle = sniff.displayTitle;
        }

        let elapsed = Math.round((Date.now() - start) / 1000);
        updateRightSideFloaty(displayTitle, activeRooms, "等福袋(" + elapsed + "/" + waitTotal + "s)");

        let bag = findTopLeftFudai(W, H);
        if (bag) {
            writeLog("进房 " + elapsed + "s 检测到福袋(" + (bag.tag || "图标") + ")");
            return bag;
        }
        sleepWithPauseCheck(1000);
    }
    return null;
}

function refreshStuckBagInRoom(curRoom, activeRooms, W, H, enterWaitSec) {
    let stuckMethod = storage.get("stuckRefreshMethod", "swipe");
    if (stuckMethod === "reenter") {
        if (switchByCloseToLiveList(curRoom, activeRooms, W, H)) {
            curRoom.lastEnterAt = Date.now();
            waitRoomReadyPatiently(curRoom.name, activeRooms, W, H, enterWaitSec);
        }
        return;
    }

    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    swipe(sx, Math.floor(H * 0.76), ex, Math.floor(H * 0.20), random(350, 480));
    sleepWithPauseCheck(random(2800, 3800));
    swipe(ex, Math.floor(H * 0.22), sx, Math.floor(H * 0.78), random(350, 480));
    sleepWithPauseCheck(random(1500, 2200));

    let sniff = sniffCurrentRoom(W, H, activeRooms);
    if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2 && !isStrictRoomMatch(sniff.rawCleanTitle, curRoom)) {
        writeLog("上下滑后位置偏移，从关注列表精准重进: " + curRoom.name);
        switchByCloseToLiveList(curRoom, activeRooms, W, H);
    }

    waitRoomReadyPatiently(curRoom.name, activeRooms, W, H, enterWaitSec);
}

// ==================== 8. 三重混合福袋识别引擎 ====================

function parseFlexibleCountdownSec(txt) {
    if (!txt) return 0;
    let s = String(txt).trim();

    let m1 = s.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
    if (m1) {
        let mm = parseInt(m1[1]);
        let ss = parseInt(m1[2]);
        if (mm <= 20 && ss < 60) return mm * 60 + ss;
    }

    let m2 = s.match(/(?:^|\D)(0\d|1[0-4])([0-5]\d)(?:\D|$)/);
    if (m2) {
        let mm = parseInt(m2[1]);
        let ss = parseInt(m2[2]);
        let total = mm * 60 + ss;
        if (total >= 5 && total <= 900) return total;
    }
    return 0;
}

function findFudaiIconByColor(W, H) {
    if (!storage.get("colorIconDetect", true)) return null;
    try {
        let screen = captureScreen();
        if (!screen) return null;

        let regX = Math.floor(W * 0.02);
        let regY = Math.floor(H * 0.122);
        let regW = Math.floor(W * 0.48);
        let regH = Math.floor(H * 0.046);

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

function findTopLeftFudai(W, H) {
    let roiL = 0;
    let roiT = Math.floor(H * 0.09);
    let roiW = Math.floor(W * 0.55);
    let roiH = Math.floor(H * 0.12);

    let fullLineReg = /.*(\d{1,2})\s*[:：]\s*(\d{2}).*/;
    let node = descMatches(fullLineReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(140) ||
               textMatches(fullLineReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(140);
    if (node) {
        let b = node.bounds();
        let txt = node.desc() || node.text() || "";
        let sec = parseFlexibleCountdownSec(txt);
        if (sec > 3) {
            return { x: b.centerX(), y: b.centerY() - 18, remainSec: sec, tag: "节点时间" };
        }
    }

    let kwNode = descContains("福袋").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(100) ||
                 descContains("待参与").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(100) ||
                 descContains("已参与").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(100);
    if (kwNode) {
        let b = kwNode.bounds();
        return { x: b.centerX(), y: b.centerY() - 15, remainSec: 0, tag: "节点文字" };
    }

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
    return findFudaiIconByColor(W, H);
}

// ==================== 9. 左右双列卡片垂直聚类扫描（彻底杜绝把卡片第2行标题当新店） ====================

/**
 * 将单列内的多行 OCR 文本按垂直距离聚类为独立的“直播间卡片对象”：
 * 在“正在直播”列表中，同一个卡片的【店名行(如汉鼎户外旗舰店)】与【直播标题行(如汉鼎1号七代极轻)】垂直距离仅约 4%~8% H，
 * 而上下两个不同卡片之间的垂直距离超过 28% H。
 * 因此将垂直间距 < 11% H 的相邻文字合并为同一张卡片，彻底防止把已访问卡片的第2行标题当成新直播间！
 */
function clusterColumnIntoCards(ocrItems, colClickX, listTop, H) {
    let validLines = [];
    for (let i = 0; i < ocrItems.length; i++) {
        let raw = ocrItems[i].text.replace(/\s+/g, "");
        if (!raw || raw.length < 2) continue;
        if (raw === "卖货" || raw.indexOf("正在直") !== -1 || raw.indexOf("直播中") !== -1 ||
            raw.indexOf("没有更多") !== -1 || /^\d+$/.test(raw)) {
            continue;
        }
        validLines.push({
            text: raw,
            absY: ocrItems[i].bounds.centerY() + listTop
        });
    }

    validLines.sort((a, b) => a.absY - b.absY);

    let groups = [];
    for (let i = 0; i < validLines.length; i++) {
        let ln = validLines[i];
        if (groups.length === 0) {
            groups.push({ lines: [ln.text], minY: ln.absY, maxY: ln.absY });
        } else {
            let lastG = groups[groups.length - 1];
            // 同一张卡片底部的店名与副标题垂直间距在 10% H 以内
            if (ln.absY - lastG.maxY < H * 0.10) {
                lastG.lines.push(ln.text);
                lastG.maxY = ln.absY;
            } else {
                groups.push({ lines: [ln.text], minY: ln.absY, maxY: ln.absY });
            }
        }
    }

    let cards = [];
    for (let i = 0; i < groups.length; i++) {
        let g = groups[i];
        // 通常卡片底部的第1行是店名，若第2行含“旗舰/专卖/店”而第1行是封面角标，优先选含“店/旗舰/官方”的行作为主店名
        let primaryTitle = g.lines[0];
        for (let k = 0; k < g.lines.length; k++) {
            let lineTxt = g.lines[k];
            if (lineTxt.indexOf("旗舰") !== -1 || lineTxt.indexOf("专卖") !== -1 || lineTxt.indexOf("专营") !== -1 || lineTxt.indexOf("官方") !== -1) {
                primaryTitle = lineTxt;
                break;
            }
        }
        cards.push({
            shopTitle: primaryTitle,
            fullCardText: g.lines.join(" "),
            clickX: colClickX,
            clickY: Math.max(Math.floor(H * 0.16), g.minY - 40)
        });
    }
    return cards;
}

function scanTwoColumnLiveList(W, H) {
    setFloatyVisible(false);
    let listTop = Math.floor(H * 0.11);
    let listHeight = Math.floor(H * 0.87);
    let halfW = Math.floor(W * 0.50);

    let leftRes = recognizeRegion(0, listTop, halfW, listHeight);
    let rightRes = recognizeRegion(halfW, listTop, W - halfW, listHeight);
    setFloatyVisible(true);

    let leftCards = clusterColumnIntoCards(leftRes, Math.floor(W * 0.25), listTop, H);
    let rightCards = clusterColumnIntoCards(rightRes, Math.floor(W * 0.75), listTop, H);

    // 按从上到下、先左后右的顺序排列当前屏幕上的所有卡片
    let allCards = leftCards.concat(rightCards);
    allCards.sort((a, b) => a.clickY - b.clickY);
    return allCards;
}

function switchByCloseToLiveList(targetRoom, activeRooms, W, H) {
    if (!safeExitRoomToLiveList(W, H)) {
        return false;
    }

    let hasRewoundToTop = false;

    for (let step = 0; step < 8; step++) {
        waitIfPaused();
        dismissUnexpectedPopups(W, H);

        let cards = scanTwoColumnLiveList(W, H);
        for (let i = 0; i < cards.length; i++) {
            let card = cards[i];
            if (isStrictRoomMatch(card.fullCardText, targetRoom) || isStrictRoomMatch(card.shopTitle, targetRoom)) {
                writeLog("列表匹配成功[" + targetRoom.name + "]，点击进入");
                safeClick(card.clickX, card.clickY, 10);
                sleepWithPauseCheck(random(900, 1300));

                if (!isOnLiveListPage(W, H)) {
                    targetRoom.failEnterCount = 0;
                    targetRoom.wrongRoomStrikes = 0;
                    targetRoom.isLive = true;
                    return true;
                }
            }
        }

        if (isLiveListAtBottom(W, H)) {
            if (!hasRewoundToTop) {
                hasRewoundToTop = true;
                scrollLiveListToTopGentle(W, H);
                continue;
            } else {
                writeLog("已从顶到底完整扫描，未见: " + targetRoom.name);
                break;
            }
        }

        writeLog("当前屏未见[" + targetRoom.name + "]，慢滑下一排...");
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        sleepWithPauseCheck(random(1000, 1400));
    }

    targetRoom.failEnterCount = (targetRoom.failEnterCount || 0) + 1;
    targetRoom.lastCheckedAt = Date.now();
    if (targetRoom.failEnterCount >= 2) {
        targetRoom.isLive = false;
        writeLog(targetRoom.name + " 连续未找到，暂标为已下播");
    }
    return false;
}

function switchBySwipeUpDown(targetRoom, activeRooms, W, H) {
    let maxSwipes = storage.get("maxSwipeCount", 6);
    for (let step = 1; step <= maxSwipes; step++) {
        waitIfPaused();
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(340, 480));
        sleepWithPauseCheck(random(1800, 2500));

        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.matchedIdx !== -1 && activeRooms[sniff.matchedIdx].name === targetRoom.name) {
            targetRoom.failEnterCount = 0;
            return true;
        }
    }
    for (let step = 1; step <= maxSwipes; step++) {
        waitIfPaused();
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.22), ex, Math.floor(H * 0.78), random(340, 480));
        sleepWithPauseCheck(random(1800, 2500));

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
        writeLog("直播间内滑动未找到目标房，使用关注列表兜底");
    }
    return switchByCloseToLiveList(targetRoom, activeRooms, W, H);
}

/**
 * 模式A探测新直播间并自动去重入列（绝不重复添加同一家店！）
 */
function probeNewRoomForTargetPrize(W, H, sniffInfo, activeRooms, enterWaitSec) {
    let rawTitle = sniffInfo.rawCleanTitle || "";
    if (!rawTitle || rawTitle.length < 2) {
        sleepWithPauseCheck(800);
        let retrySniff = sniffCurrentRoom(W, H, activeRooms);
        rawTitle = retrySniff.rawCleanTitle || "";
    }

    // 1. 先检查该房间是否其实已经在 activeRooms 队列里了！
    if (rawTitle.length >= 2) {
        let existIdx = findExistingRoomIndex(rawTitle, activeRooms);
        if (existIdx !== -1) {
            writeLog("[" + rawTitle + "]已在队列第" + (existIdx + 1) + "号，不重复添加");
            return { addedIdx: existIdx };
        }
        if (isInTempBlacklist(rawTitle)) {
            writeLog("[" + rawTitle + "]在临时跳过名单中，切下一间");
            return { addedIdx: -1 };
        }
    }

    let topBag = findTopLeftFudai(W, H);
    if (!topBag) {
        topBag = waitRoomReadyPatiently(rawTitle || "识别店名中..", activeRooms, W, H, enterWaitSec);
    }

    if (!rawTitle || rawTitle.length < 2) {
        let s2 = sniffCurrentRoom(W, H, activeRooms);
        rawTitle = s2.rawCleanTitle || "";
    }

    if (!topBag) {
        writeLog("已等满 " + enterWaitSec + "s 仍无福袋，跳过[" + (rawTitle || "当前房") + "]");
        addTempBlacklist(rawTitle, 12);
        return { addedIdx: -1 };
    }

    safeClick(topBag.x, topBag.y, 6);
    let popTop = Math.floor(H * 0.48);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.48));
    if (!res || res.length === 0) {
        return { addedIdx: -1 };
    }

    let prizeAreaText = "";
    let fullPopupText = "";
    let parsedSec = topBag.remainSec || 0;
    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        let absY = res[i].bounds.centerY() + popTop;
        fullPopupText += txt + " ";
        if (absY >= H * 0.56 && absY <= H * 0.76) {
            prizeAreaText += txt + " ";
        }
        let m = txt.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
        if (m) parsedSec = parseInt(m[1]) * 60 + parseInt(m[2]);
    }

    if (!storage.get("autoJoinFanClub", false) && isFanClubRequiredAndUnmet(res, fullPopupText)) {
        writeLog("需加入粉丝团(开关未开)，跳过[" + rawTitle + "]");
        closeBottomPopupSafely(W, H);
        addTempBlacklist(rawTitle, 20);
        return { addedIdx: -1 };
    }

    if (storage.get("onlyTargetPrize", true) && !checkIsTargetPrize(prizeAreaText)) {
        writeLog("发现福袋但非目标奖品[" + prizeAreaText.trim().slice(0, 10) + "]，跳过");
        closeBottomPopupSafely(W, H);
        addTempBlacklist(rawTitle, 20);
        return { addedIdx: -1 };
    }

    // 入列前再次做去重检查，确保万无一失绝不重复添加
    let roomName = rawTitle ? rawTitle.slice(0, 9) : ("目标店" + (activeRooms.length + 1));
    let duplicateIdx = findExistingRoomIndex(roomName, activeRooms);
    if (duplicateIdx !== -1) {
        let existRoom = activeRooms[duplicateIdx];
        if (parsedSec > 0) existRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
        existRoom.lastCheckedAt = Date.now();
        closeBottomPopupSafely(W, H);
        return { addedIdx: duplicateIdx };
    }

    let distinctPrefix = extractDistinctShopKey(rawTitle) || roomName.slice(0, 4);
    let newRoom = createRoomEntry(activeRooms.length, roomName, distinctPrefix + "*");
    if (parsedSec > 0) newRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
    newRoom.inspectedBagId = computeBagId(newRoom.name, newRoom.currentBagEndAt);
    newRoom.lastCheckedAt = Date.now();

    activeRooms.push(newRoom);
    writeLog("🎯 模式A纳入第" + activeRooms.length + "间: " + roomName);

    if (parsedSec > 0 && parsedSec <= newRoom.targetJoinSec) {
        inspectAndJoinInsidePopup(W, H, newRoom);
    } else {
        closeBottomPopupSafely(W, H);
    }
    return { addedIdx: activeRooms.length - 1 };
}

/**
 * 模式A从“正在直播”列表进入一个尚未探索过的新直播间：
 * 基于 clusterColumnIntoCards 聚类后的整卡信息比对，绝不把已入列卡片的第2行宣传语当成新店！
 */
function enterUnexploredRoomFromList(activeRooms, W, H) {
    if (!safeExitRoomToLiveList(W, H)) {
        return "";
    }

    let hasRewound = false;

    for (let page = 0; page < 7; page++) {
        waitIfPaused();
        dismissUnexpectedPopups(W, H);

        let cards = scanTwoColumnLiveList(W, H);
        for (let i = 0; i < cards.length; i++) {
            let card = cards[i];
            let fullTxt = card.fullCardText;
            let titleTxt = card.shopTitle;

            // 过滤掉非渔具/非店铺的杂项文字
            let isShop = (fullTxt.indexOf("店") !== -1 || fullTxt.indexOf("旗舰") !== -1 || fullTxt.indexOf("专卖") !== -1 ||
                          fullTxt.indexOf("钓") !== -1 || fullTxt.indexOf("渔") !== -1 || fullTxt.indexOf("官方") !== -1 ||
                          fullTxt.indexOf("汉鼎") !== -1 || fullTxt.indexOf("沃鼎") !== -1 || fullTxt.indexOf("光威") !== -1 ||
                          fullTxt.indexOf("具") !== -1 || fullTxt.indexOf("户外") !== -1 || fullTxt.indexOf("BKK") !== -1);
            if (!isShop) continue;

            // 检查整张卡片是否已经在临时黑名单中
            if (isInTempBlacklist(fullTxt) || isInTempBlacklist(titleTxt)) continue;

            // 检查整张卡片是否已经在 activeRooms 队列中（同时比对整卡所有行文字）
            if (findExistingRoomIndex(titleTxt, activeRooms) !== -1 || findExistingRoomIndex(fullTxt, activeRooms) !== -1) {
                continue;
            }

            let inQueue = false;
            for (let k = 0; k < activeRooms.length; k++) {
                if (isStrictRoomMatch(fullTxt, activeRooms[k]) || isStrictRoomMatch(titleTxt, activeRooms[k])) {
                    inQueue = true;
                    break;
                }
            }
            if (inQueue) continue;

            let cleanHint = titleTxt.replace(/卖货|\.\.\./g, "").slice(0, 8);
            writeLog("模式A进入新候选直播间: " + cleanHint);
            safeClick(card.clickX, card.clickY, 10);
            sleepWithPauseCheck(random(800, 1200));
            return cleanHint;
        }

        if (isLiveListAtBottom(W, H)) {
            if (!hasRewound) {
                hasRewound = true;
                scrollLiveListToTopGentle(W, H);
                continue;
            }
            break;
        }

        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        sleepWithPauseCheck(1100);
    }
    return "";
}

// ==================== 10. 弹窗内粉丝团处理、奖品过滤与压哨报名 ====================

function isFanClubRequiredAndUnmet(resList, fullPopupText) {
    if (fullPopupText.indexOf("粉丝团") === -1) return false;
    for (let i = 0; i < resList.length; i++) {
        let t = resList[i].text;
        if (t.indexOf("加入粉丝团") !== -1 || t.indexOf("加入购物粉丝团") !== -1) {
            if (fullPopupText.indexOf("未达成") !== -1 && fullPopupText.indexOf("一键发表评论") === -1) {
                return true;
            }
        }
    }
    return false;
}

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

    if (fullPopupText.indexOf("福袋") === -1 && fullPopupText.indexOf("后开奖") === -1 &&
        fullPopupText.indexOf("发表评论") === -1 && fullPopupText.indexOf("任务已完成") === -1 &&
        fullPopupText.indexOf("请勿离开") === -1 && fullPopupText.indexOf("粉丝团") === -1) {
        return;
    }

    curRoom.inspectedBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
    curRoom.lastCheckedAt = Date.now();

    if (fullPopupText.indexOf("任务已完成") !== -1 || fullPopupText.indexOf("请勿离开直播间") !== -1 || fullPopupText.indexOf("失去抽奖资格") !== -1) {
        if (!curRoom.isJoined) {
            curRoom.isJoined = true;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("弹窗核实已报名 [" + curRoom.name + "]，统计+1");
        }
        closeBottomPopupSafely(W, H);
        return;
    }

    let allowFanClub = storage.get("autoJoinFanClub", false);
    if (!allowFanClub && isFanClubRequiredAndUnmet(res, fullPopupText)) {
        curRoom.isBadPrize = true;
        writeLog("需加入粉丝团(开关未开)，跳过[" + curRoom.name + "]");
        closeBottomPopupSafely(W, H);
        return;
    }

    if (storage.get("onlyTargetPrize", true) && (fullPopupText.indexOf("福袋") !== -1 || fullPopupText.indexOf("参考价值") !== -1 || fullPopupText.indexOf("免费购") !== -1)) {
        if (!checkIsTargetPrize(prizeAreaText)) {
            curRoom.isBadPrize = true;
            writeLog("过滤非目标奖品 [" + prizeAreaText.trim().slice(0, 10) + "]");
            closeBottomPopupSafely(W, H);
            return;
        } else {
            curRoom.isBadPrize = false;
        }
    }

    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;
    if (remainSec > curRoom.targetJoinSec) {
        writeLog("已记录[" + curRoom.name + "] " + remainSec + "s (定于" + curRoom.targetJoinSec + "s压哨)，收起弹窗");
        closeBottomPopupSafely(W, H);
        return;
    }

    if (allowFanClub) {
        for (let i = 0; i < res.length; i++) {
            let t = res[i].text;
            let absY = res[i].bounds.centerY() + popTop;
            if (absY >= H * 0.78 && (t.indexOf("加入粉丝团") !== -1 || t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("去加入") !== -1)) {
                writeLog("自动点击[" + t + "]...");
                safeClick(res[i].bounds.centerX(), absY, 10);
                handlePossibleSecondaryPrompt(W, H, true);
                sleepWithPauseCheck(1200);
                res = recognizeRegion(0, popTop, W, Math.floor(H * 0.48));
                break;
            }
        }
    }

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("一键发表评论") !== -1 || txt.indexOf("发表评论") !== -1 || txt.indexOf("一键发评论") !== -1 || txt.indexOf("参与福袋") !== -1) {
            let btnX = res[i].bounds.centerX();
            let btnY = res[i].bounds.centerY() + popTop;
            writeLog("压哨时间到(" + remainSec + "s)，点击: " + txt);
            safeClick(btnX, btnY, 10);

            handlePossibleSecondaryPrompt(W, H, allowFanClub);

            if (storage.get("reopenVerify", true)) {
                sleepWithPauseCheck(1200);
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
                    closeBottomPopupSafely(W, H);
                }
            } else {
                curRoom.isJoined = true;
                storage.put("joinCount", storage.get("joinCount", 0) + 1);
            }
            return;
        }
    }

    closeBottomPopupSafely(W, H);
}

function handlePossibleSecondaryPrompt(W, H, allowFanClub) {
    let subRes = recognizeRegion(0, Math.floor(H * 0.45), W, Math.floor(H * 0.50));
    for (let i = 0; i < subRes.length; i++) {
        let t = subRes[i].text;
        if (t.indexOf("同意并加入") !== -1 || t.indexOf("加入会员") !== -1 || t === "发送" ||
            (allowFanClub && (t.indexOf("加入粉丝团") !== -1 || t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("确认加入") !== -1))) {
            let bx = subRes[i].bounds.centerX();
            let by = subRes[i].bounds.centerY() + Math.floor(H * 0.45);
            writeLog("点击二级确认按钮: " + t);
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
        let bestPick = pickBestRoomByCountdown(activeRooms, curIdx);
        let nextIdx = bestPick.idx !== -1 ? bestPick.idx : 0;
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
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(340, 480));
        sleepWithPauseCheck(random(900, 1400));
        waitRoomReadyPatiently("", activeRooms, W, H, enterWaitSec);
    } else {
        let enteredHint = enterUnexploredRoomFromList(activeRooms, W, H);
        if (enteredHint) {
            waitRoomReadyPatiently(enteredHint, activeRooms, W, H, enterWaitSec);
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

    for (let i = 0; i < activeRooms.length; i++) {
        if (!activeRooms[i].isLive && (now - activeRooms[i].lastCheckedAt > 90000)) {
            activeRooms[i].isLive = true;
            activeRooms[i].failEnterCount = 0;
        }
    }

    for (let i = 0; i < activeRooms.length; i++) {
        if (i === curIdx) continue;
        let r = activeRooms[i];
        if (!r.isLive || r.isBadPrize) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            if (rem > 22 && rem <= 90 && rem < curRem - 12) {
                return { idx: i, reason: "SOONER" };
            }
        }
    }

    for (let i = 1; i <= activeRooms.length; i++) {
        let idx = (Math.max(0, curIdx) + i) % activeRooms.length;
        if (idx === curIdx) continue;
        let r = activeRooms[idx];
        if (!r.isLive) continue;
        if (r.lastCheckedAt === 0 && r.currentBagEndAt <= now) {
            return { idx: idx, reason: "UNCHECKED" };
        }
    }

    let soonestIdx = -1;
    let soonestRem = (curIdx >= 0 && curIdx < activeRooms.length && activeRooms[curIdx].isBadPrize) ? 9999 : (curRem - 15);

    for (let i = 0; i < activeRooms.length; i++) {
        if (i === curIdx) continue;
        let r = activeRooms[i];
        if (!r.isLive || r.isBadPrize) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            if (rem > 22 && rem < soonestRem) {
                soonestRem = rem;
                soonestIdx = i;
            }
        }
    }
    if (soonestIdx !== -1) {
        return { idx: soonestIdx, reason: "SOONER" };
    }

    for (let i = 1; i <= activeRooms.length; i++) {
        let idx = (Math.max(0, curIdx) + i) % activeRooms.length;
        if (idx === curIdx) continue;
        let r = activeRooms[idx];
        if (!r.isLive) continue;
        if (r.currentBagEndAt <= now && (now - r.lastCheckedAt > 40000)) {
            return { idx: idx, reason: "REPROBE" };
        }
    }

    return { idx: -1, reason: "" };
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