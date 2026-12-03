"ui";

/**
 * 抖音鱼竿/通用多直播间福袋助手 v17.0 (59秒零延迟精准狙击 + 店名绑定免验奖品 + 放大图特征定制版)
 *
 * 本版核心升级：
 * 1. [彻底解决“设了59秒报名却等到43秒才点开”的16秒延迟问题]
 *    - ① 单调递减时间防跳变锁：过滤放大图中白色“福”字粘连数字导致的异常时间跳变(如把00:59误读成08:59)，倒计时只准向下走；
 *    - ② 福袋坐标记忆锁(lastBagX, lastBagY)：平时看到福袋即锁定坐标，一到59秒无需重新找图，0毫秒延迟直接点击已锁定的福袋坐标！
 *    - ③ 压哨前15秒“静默狙击模式”：剩余时间进入(报名秒数+15s)内自动停止点赞与无关扫描，每0.25秒极速看表，到点秒点！
 *    - ④ 直播间内零 findOne() 无障碍阻塞：仅在倒计时<=5秒(快开奖)时才扫描居中开奖弹窗，平时绝不空耗OCR。
 * 2. [新增“目标礼品与店名绑定”免重复开窗验证]
 *    - 某店验证过一次是鱼竿(或模式B勾选的指定店铺)，自动与店名绑定！后续新福袋直接读左上角时间，绝不点开弹窗验货，直到59秒才点开报名！
 * 3. [基于上传的 03:16 福袋放大图定制视觉算法]
 *    - 精准匹配“上紫粉袋身 + 中白蝴蝶结/福字 + 下深色胶囊白字”垂直结构，并剥离“福”字笔画对分钟数的粘连干扰。
 */

let storage = storages.create("fishing_rod_fudai_v170");

const DEFAULT_FIXED_ROOMS = [
    { enabled: true,  name: "汉鼎官方旗舰店", matchKey: "汉鼎*官方*" },
    { enabled: true,  name: "汉鼎户外旗舰店", matchKey: "汉鼎*户外*" },
    { enabled: true,  name: "领路人官方旗舰店", matchKey: "领路*" },
    { enabled: false, name: "沃鼎官方旗舰店", matchKey: "沃鼎*官方*" },
    { enabled: false, name: "富源百川官方旗舰店", matchKey: "富源*百川*" },
    { enabled: false, name: "美人鱼官方旗舰店", matchKey: "美人鱼*官方*" }
];

function sanitizeMatchKey(roomName, rawKey) {
    let nameStr = String(roomName || "").trim();
    let keyStr = String(rawKey || "").trim();
    if (!keyStr) return nameStr.slice(0, 2) + "*";

    if (nameStr.indexOf("领路") !== -1) {
        return "领路*";
    }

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
            <text text="抖音多直播间福袋助手 v17.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

            {/* 一、巡查模式与OCR引擎选择 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、选择巡查模式与OCR识别引擎" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="patrolModeGroup" orientation="vertical">
                        <radio id="modeSequential" text="模式C(推荐)：关注流顺序上下滑模式 (从第1个直播间进入，上下滑X个房间，非目标见名秒滑过)" checked="{{storage.get('patrolMode', 'sequential') === 'sequential'}}" textSize="12sp"/>
                        <radio id="modeFixed" text="模式B：指定名单模式 (按下方勾选的1~6个指定直播间切换)" checked="{{storage.get('patrolMode', 'sequential') === 'fixed'}}" textSize="12sp"/>
                        <radio id="modeDynamic" text="模式A：关注列表自动搜寻模式 (退回列表挑满N个目标房)" checked="{{storage.get('patrolMode', 'sequential') === 'dynamic'}}" textSize="12sp"/>
                    </radiogroup>

                    <text text="选择OCR文字识别插件：" textSize="11sp" textColor="#0055AA" marginTop="4"/>
                    <radiogroup id="ocrEngineGroup" orientation="horizontal">
                        <radio id="ocrMlkit" text="ML Kit(最快最稳)" checked="{{storage.get('ocrMode', 'mlkit') === 'mlkit'}}" textSize="11sp"/>
                        <radio id="ocrRapid" text="Rapid OCR" checked="{{storage.get('ocrMode', 'mlkit') === 'rapid'}}" textSize="11sp"/>
                        <radio id="ocrPaddle" text="Paddle OCR" checked="{{storage.get('ocrMode', 'mlkit') === 'paddle'}}" textSize="11sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical" bg="#E8F5E9" padding="6 4" marginTop="4">
                        <text text="【模式C/A】巡查房间数 X：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="dynamicMaxN" inputType="number" text="{{storage.get('dynamicMaxN', '6')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="个 | 留房守候阈值：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="stayThresholdSec" inputType="number" text="{{storage.get('stayThresholdSec', '65')}}" w="45dp" textSize="13sp" gravity="center"/>
                        <text text="秒" textSize="12sp" textColor="#1B5E20"/>
                    </horizontal>

                    <horizontal gravity="center_vertical" bg="#FFF8E1" padding="6 3" marginTop="2">
                        <text text="非目标礼品房见名直接滑过记忆时长：" textSize="11sp" textColor="#BF360C"/>
                        <input id="badPrizeSkipMin" inputType="number" text="{{storage.get('badPrizeSkipMin', '30')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="分钟 (期间滑到该房0秒直过)" textSize="11sp" textColor="#BF360C"/>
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

            {/* 二、压哨秒数、店名绑定免验、粉丝团开关与切房设置 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、精准压哨秒数、店名绑定免验与切房设置" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>

                    <horizontal gravity="center_vertical" bg="#FFEBEE" padding="6 4">
                        <text text="压哨报名触发秒数：" textSize="12sp" textColor="#B71C1C" textStyle="bold"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '55')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp" textColor="#B71C1C"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '59')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="秒 (到点0延迟秒点!)" textSize="11sp" textColor="#B71C1C"/>
                    </horizontal>

                    <Switch id="bindShopPrizeToggle" text="目标礼品与店名绑定 (验过一次鱼竿或模式B勾选店，直接读左上角时间，平时不点开福袋!)" checked="{{storage.get('bindShopPrize', true)}}" textSize="12sp" textColor="#0055AA" textStyle="bold" margin="0 2"/>
                    <Switch id="joinImmediatelyToggle" text="不压哨，见到目标福袋无论剩几分钟立即点开报名" checked="{{storage.get('joinImmediately', false)}}" textSize="12sp" margin="0 2"/>

                    <horizontal gravity="center_vertical">
                        <text text="平时检测间隔：" textSize="12sp" w="95dp"/>
                        <input id="pollMinSec" inputType="number" text="{{storage.get('pollMinSec', '1')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="pollMaxSec" inputType="number" text="{{storage.get('pollMaxSec', '1')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (压哨前15s自动0.25s极速扫)" textSize="11sp" textColor="#1B5E20"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋：" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec', '12')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (出福袋即刻识别)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="autoJoinFanClubToggle" text="允许自动点击“加入粉丝团/购物粉丝团”(可能消耗1抖币)" checked="{{storage.get('autoJoinFanClub', false)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="onlyTargetPrizeToggle" text="开启礼品名称过滤 (非目标礼品自动标出并见名秒滑过)" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp" margin="0 2"/>
                    <horizontal gravity="center_vertical">
                        <text text="礼品必含词：" textSize="12sp" w="85dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', '钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿,钓杆,鱼杆,综合杆,单杆,综合')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除干扰词：" textSize="12sp" w="85dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', '竿包,杆包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>

                    <Switch id="colorIconDetectToggle" text="开启放大图定制版福袋色彩结构定位" checked="{{storage.get('colorIconDetect', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="reopenVerifyToggle" text="报名后核实“任务已完成/已参与”状态" checked="{{storage.get('reopenVerify', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="switchRoomToggle" text="开启跨直播间切换 (单房间卡福袋自动上下滑刷新)" checked="{{storage.get('switchRoom', true)}}" textSize="12sp" margin="0 2"/>

                    <text text="当福袋结束后新福袋卡住不显示时 (刷新方式)：" textSize="12sp" textColor="#0055AA" marginTop="4"/>
                    <radiogroup id="stuckRefreshGroup" orientation="vertical">
                        <radio id="stuckSwipe" text="刷新A：上下滑动到另一直播间再滑回来 (速度快，推荐)" checked="{{storage.get('stuckRefreshMethod', 'swipe') === 'swipe'}}" textSize="12sp"/>
                        <radio id="stuckReenter" text="刷新B：点右上角X关闭后从关注列表重新进入" checked="{{storage.get('stuckRefreshMethod', 'swipe') === 'reenter'}}" textSize="12sp"/>
                    </radiogroup>

                    <text text="【模式B】切换直播间方式：" textSize="12sp" textColor="#444444" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="vertical">
                        <radio id="methodCloseList" text="切房1：点右上角X从关注“正在直播”列表进 (推荐，最准)" checked="{{storage.get('switchMethod', 'list') === 'list'}}" textSize="12sp"/>
                        <radio id="methodSwipeStream" text="切房2：在直播间内直接上下滑动寻找指定房" checked="{{storage.get('switchMethod', 'list') === 'swipe'}}" textSize="12sp"/>
                    </radiogroup>
                    <horizontal gravity="center_vertical">
                        <text text="单次最多滑动：" textSize="12sp" w="95dp"/>
                        <input id="maxSwipeCount" inputType="number" text="{{storage.get('maxSwipeCount', '8')}}" w="45dp" textSize="12sp" gravity="center"/>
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
                    <Switch id="randomLikeToggle" text="偶尔随机连点 2~10 下点赞 (压哨前15秒自动静默不点赞防延迟!)" checked="{{storage.get('randomLike', true)}}" textSize="12sp"/>
                    <Switch id="autoHomeToggle" text="超时无福袋自动退回桌面息屏 (默认关闭防误退)" checked="{{storage.get('autoHome', false)}}" textSize="12sp"/>
                    
                    <text id="statText" text="累计真实参与：0 次 | 累计中奖：0 次" textSize="13sp" textColor="#0066CC" marginTop="4"/>
                    <text id="logText" text="最近状态：等待启动..." textSize="11sp" textColor="#666666" marginTop="2"/>
                    <button id="resetStatBtn" text="清零统计与店铺绑定缓存" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                </vertical>
            </card>

            <horizontal marginTop="6">
                <button id="startBtn" text="保存并启动 v17.0" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
                <button id="stopBtn" text="停止运行" w="105dp" h="46dp" textSize="14sp" marginLeft="8"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局状态、目标店铺绑定库与安全回收 ====================
let workThread = null;
let floatWindow = null;
let currentOcrMode = "mlkit";
let isPaused = false;
let tempSkipBlacklist = {};
let badPrizeShopMap = {};  // 非目标礼品店铺特征词 -> 免检过期时间戳
let goodPrizeShopMap = {}; // 已确认为目标鱼竿的店铺特征词 -> true (绑定后直接读左上角时间，平时不点开福袋!)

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
        device.cancelKeepingAwake();
    } catch (e) {}
}

events.on("exit", function () {
    cleanupResources();
});

function waitIfPaused() {
    while (isPaused) {
        sleep(250);
    }
}

function sleepWithPauseCheck(ms) {
    let step = 200;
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
    badPrizeShopMap = {};
    goodPrizeShopMap = {};
    refreshStatUI();
    writeLog("统计数据与店铺奖品绑定缓存已清零");
    toast("统计与店铺绑定缓存已清零");
});

ui.stopBtn.on("click", () => {
    cleanupResources();
    writeLog("脚本已手动停止");
    toast("脚本已停止");
});

function saveUIConfigs() {
    let pMode = "sequential";
    if (ui.modeFixed.isChecked()) pMode = "fixed";
    else if (ui.modeDynamic.isChecked()) pMode = "dynamic";
    storage.put("patrolMode", pMode);

    let oMode = "mlkit";
    if (ui.ocrRapid.isChecked()) oMode = "rapid";
    else if (ui.ocrPaddle.isChecked()) oMode = "paddle";
    storage.put("ocrMode", oMode);

    let dynN = parseInt(ui.dynamicMaxN.text().trim()) || 6;
    storage.put("dynamicMaxN", Math.max(1, Math.min(10, dynN)));

    let staySec = parseInt(ui.stayThresholdSec.text().trim()) || 65;
    storage.put("stayThresholdSec", Math.max(20, Math.min(600, staySec)));

    let badSkipM = parseInt(ui.badPrizeSkipMin.text().trim()) || 30;
    storage.put("badPrizeSkipMin", Math.max(5, Math.min(180, badSkipM)));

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

    storage.put("bindShopPrize", ui.bindShopPrizeToggle.isChecked());
    storage.put("joinImmediately", ui.joinImmediatelyToggle.isChecked());

    let pMin = parseInt(ui.pollMinSec.text().trim()) || 1;
    let pMax = parseInt(ui.pollMaxSec.text().trim()) || 1;
    if (pMin > pMax) { let t = pMin; pMin = pMax; pMax = t; }
    storage.put("pollMinSec", Math.max(1, pMin));
    storage.put("pollMaxSec", Math.max(1, pMax));

    let waitS = parseInt(ui.enterWaitSec.text().trim()) || 12;
    storage.put("enterWaitSec", Math.max(4, Math.min(30, waitS)));

    let minS = parseInt(ui.joinMinSec.text().trim()) || 55;
    let maxS = parseInt(ui.joinMaxSec.text().trim()) || 59;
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
    storage.put("maxSwipeCount", parseInt(ui.maxSwipeCount.text().trim()) || 8);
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
            badPrizeShopMap = {};
            initOcrEngine();
            initCompactRightFloaty();
            toast("v17.0 启动成功！请切到抖音画面");
            sleep(1200);
            let mode = storage.get("patrolMode", "sequential");
            if (mode === "sequential") {
                runModeCSequentialEngine();
            } else {
                runPatrolEngine();
            }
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
            <vertical w="144dp" margin="0" padding="0">
                <horizontal gravity="center_vertical" margin="0" padding="0">
                    <text text="当前:" textColor="#BBBBBB" textSize="9.5sp" includeFontPadding="false"/>
                    <text id="fwCurName" text="v17识别中.." textColor="#00FF7F" textSize="10sp" textStyle="bold" maxLines="1" ellipsize="end" marginLeft="2dp" includeFontPadding="false"/>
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
                    <text id="fwItem8" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                    <text id="fwItem9" text="" textColor="#FFFFFF" textSize="9.5sp" includeFontPadding="false" margin="0 1px" padding="0" visibility="gone"/>
                </vertical>

                <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>
                <text id="fwBottomStat" text="已抢:0次 | 待机" textColor="#FFD700" textSize="8.5sp" maxLines="1" ellipsize="end" includeFontPadding="false"/>

                <horizontal gravity="center_vertical" marginTop="3dp">
                    <text id="fwPauseBtn" text="暂停" bg="#E68A00" textColor="#FFFFFF" textSize="9.5sp" textStyle="bold" gravity="center" padding="0 3dp" w="0dp" layout_weight="1" marginRight="3dp"/>
                    <text id="fwStopBtn" text="结束" bg="#D93025" textColor="#FFFFFF" textSize="9.5sp" textStyle="bold" gravity="center" padding="0 3dp" w="0dp" layout_weight="1" marginLeft="3dp"/>
                </horizontal>
            </vertical>
        </frame>
    );
    floatWindow.setPosition(Math.floor(device.width * 0.60), Math.floor(device.height * 0.20));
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
    let W = device.width;
    let H = device.height;
    ui.run(() => {
        try {
            if (floatWindow && floatWindow.fwRoot) {
                if (visible) {
                    floatWindow.setPosition(Math.floor(W * 0.60), Math.floor(H * 0.20));
                    floatWindow.fwRoot.setVisibility(0);
                    floatWindow.setTouchable(true);
                } else {
                    floatWindow.fwRoot.setVisibility(4);
                    floatWindow.setTouchable(false);
                    floatWindow.setPosition(-1000, -1000);
                }
            }
        } catch (e) {}
    });
    sleep(visible ? 80 : 260);
}

function updateRightSideFloaty(curSniffedTitle, activeRooms, actionStatus) {
    if (!floatWindow) return;
    let now = Date.now();
    let itemTexts = [];

    if (activeRooms.length === 0) {
        itemTexts.push("正在读取直播间...");
    } else {
        for (let i = 0; i < Math.min(10, activeRooms.length); i++) {
            let r = activeRooms[i];
            let fullName = r.name;

            let statusSecondLine = "   待巡查";
            if (!r.isLive) {
                statusSecondLine = "   已下播";
            } else if (isRoomPermanentBadPrize(r)) {
                statusSecondLine = "   非目标礼品(秒过)";
            } else if (r.currentBagEndAt > now) {
                let rem = Math.max(0, Math.round((r.currentBagEndAt - now) / 1000));
                let mm = Math.floor(rem / 60);
                let ss = rem % 60;
                let fmt = (mm < 10 ? "0" + mm : mm) + ":" + (ss < 10 ? "0" + ss : ss);

                if (r.isJoined) {
                    statusSecondLine = "   " + fmt + " [已参与]";
                } else if (storage.get("joinImmediately", false)) {
                    statusSecondLine = "   " + fmt + " [立即报]";
                } else {
                    statusSecondLine = "   " + fmt + " (" + r.targetJoinSec + "s秒报)";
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
            floatWindow.fwItem4, floatWindow.fwItem5, floatWindow.fwItem6, floatWindow.fwItem7,
            floatWindow.fwItem8, floatWindow.fwItem9
        ];
        for (let idx = 0; idx < 10; idx++) {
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

// ==================== 4. 图像放大增强 (Upscale OCR) 与零延迟点击封装 ====================

function initOcrEngine() {
    currentOcrMode = storage.get("ocrMode", "mlkit");
    try {
        if (typeof ocr !== "undefined") {
            ocr.mode = currentOcrMode;
            writeLog("v17 已启用 OCR: " + currentOcrMode);
        }
    } catch (e) {
        currentOcrMode = "mlkit";
        try { ocr.mode = "mlkit"; } catch (err) {}
    }
}

function runOcrOnClip(clip, clipW, clipH, scaleFactor) {
    let raw = null;
    let sc = scaleFactor || 1.0;

    try {
        if (typeof ocr !== "undefined") {
            if (currentOcrMode === "mlkit" && ocr.mlkit && typeof ocr.mlkit.detect === "function") {
                raw = ocr.mlkit.detect(clip);
            } else if (currentOcrMode === "rapid" && ocr.rapid && typeof ocr.rapid.detect === "function") {
                raw = ocr.rapid.detect(clip);
            } else if (currentOcrMode === "paddle" && ocr.paddle && typeof ocr.paddle.detect === "function") {
                raw = ocr.paddle.detect(clip);
            } else if (typeof ocr.detect === "function") {
                ocr.mode = currentOcrMode;
                raw = ocr.detect(clip);
            }
        }
    } catch (e) {}

    if (!raw || raw.length === 0) {
        try {
            if (typeof ocr !== "undefined") {
                if (ocr.mlkit && typeof ocr.mlkit.detect === "function") {
                    raw = ocr.mlkit.detect(clip);
                } else if (typeof ocr.detect === "function") {
                    ocr.mode = "mlkit";
                    raw = ocr.detect(clip);
                }
            }
        } catch (e) {}
    }

    if (!raw || !Array.isArray(raw)) return [];

    let out = [];
    for (let i = 0; i < raw.length; i++) {
        let it = raw[i];
        if (!it) continue;

        if (typeof it === "string") {
            let s = it.trim();
            if (s) {
                out.push({
                    text: s,
                    bounds: {
                        centerX: () => Math.floor(clipW / (2 * sc)),
                        centerY: () => Math.floor(clipH / (2 * sc))
                    }
                });
            }
            continue;
        }

        let txt = it.label || it.text || it.words || "";
        let b = it.bounds || it.rect || it.box;
        if (txt) {
            let cx = Math.floor(clipW / (2 * sc));
            let cy = Math.floor(clipH / (2 * sc));
            if (b) {
                if (typeof b.centerX === "function") {
                    cx = Math.floor(b.centerX() / sc);
                    cy = Math.floor(b.centerY() / sc);
                } else if (typeof b.left === "number" && typeof b.right === "number") {
                    cx = Math.floor(((b.left + b.right) / 2) / sc);
                    cy = Math.floor(((b.top + b.bottom) / 2) / sc);
                }
            }
            out.push({
                text: String(txt).trim(),
                bounds: {
                    centerX: () => cx,
                    centerY: () => cy
                }
            });
        }
    }
    return out;
}

function recognizeRegion(left, top, width, height, optionalScale) {
    let clip = null;
    let scaledClip = null;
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

        let scale = optionalScale || 1.0;
        if (scale > 1.05 && typeof images.scale === "function") {
            scaledClip = images.scale(clip, scale, scale);
            if (scaledClip) {
                return runOcrOnClip(scaledClip, Math.floor(safeW * scale), Math.floor(safeH * scale), scale);
            }
        }

        return runOcrOnClip(clip, safeW, safeH, 1.0);
    } catch (e) {
        return [];
    } finally {
        if (scaledClip) {
            try { scaledClip.recycle(); } catch (e) {}
        }
        if (clip) {
            try { clip.recycle(); } catch (e) {}
        }
    }
}

function safeClick(x, y, customMaxOffset, fastMode) {
    waitIfPaused();
    let maxOff = customMaxOffset || 8;
    let minOff = Math.min(3, maxOff);
    let ox = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let oy = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let tx = Math.max(10, Math.min(device.width - 10, Math.floor(x + ox)));
    let ty = Math.max(10, Math.min(device.height - 10, Math.floor(y + oy)));

    let nearFloaty = (tx > device.width * 0.52 && ty > device.height * 0.15 && ty < device.height * 0.58);
    if (nearFloaty && floatWindow) {
        try { floatWindow.setTouchable(false); } catch (e) {}
        sleep(40);
    }

    press(tx, ty, random(40, 75));

    if (nearFloaty && floatWindow) {
        sleep(40);
        try { floatWindow.setTouchable(true); } catch (e) {}
    }

    sleepWithPauseCheck(fastMode ? random(450, 700) : random(900, 1500));
}

function closeBottomPopupSafely(W, H) {
    safeClick(Math.floor(W * 0.45), Math.floor(H * 0.20), 10, true);
}

/**
 * 拟人连击点赞（新增“压哨前15秒静默禁赞保护”：当距离报名点不足15秒且尚未报名时，严禁触发点赞，确保59秒0延迟秒点！）
 */
function humanBurstLike(curRoom) {
    waitIfPaused();
    if (!storage.get("randomLike", true)) return;
    if (Date.now() - lastBurstTimeAt < 10000) return;

    // 【核心防延迟保护】：如果当前房间有福袋且还没报名，当剩余时间 <= targetJoinSec + 15秒 (如 <= 74秒) 时，
    // 严禁执行耗时的连击点赞，全力准备 59 秒准时点福袋！
    if (curRoom && !curRoom.isJoined && curRoom.currentBagEndAt > Date.now()) {
        let rem = (curRoom.currentBagEndAt - Date.now()) / 1000;
        if (rem <= curRoom.targetJoinSec + 15) {
            return;
        }
    }

    if (random(1, 100) > 45) return;

    let W = device.width;
    let H = device.height;
    if (isOnLiveListPageFast(W, H)) return;

    lastBurstTimeAt = Date.now();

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
        let candY = random(Math.floor(H * z.yMin), Math.floor(H * 0.58));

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

    let tapCount = random(2, 8);
    let curX = baseX;
    let curY = baseY;

    for (let i = 0; i < tapCount; i++) {
        waitIfPaused();
        let driftX = (random(0, 1) === 0 ? 1 : -1) * random(3, 8);
        let driftY = (random(0, 1) === 0 ? 1 : -1) * random(3, 8);
        curX = Math.max(baseX - 18, Math.min(baseX + 18, curX + driftX));
        curY = Math.max(baseY - 18, Math.min(baseY + 18, curY + driftY));

        press(curX, curY, random(35, 68));
        sleep(random(75, 130));
    }
    sleepWithPauseCheck(random(300, 600));
}

// ==================== 5. 【新增】：目标礼品与店名永久绑定机制 ====================

function cleanAndNormalizeShopName(rawStr) {
    if (!rawStr) return "";
    let s = String(rawStr).replace(/\s+/g, "");

    s = s.replace(/抖音商城双11|抖音商城|抖音旗舰|关注的店|互关|已关注|\+关注|关注|正在直播|正在直|直播中|口碑分|月涨粉|万人搜过|店铺回购|好评|户外装备推荐榜|户外装备榜/g, "");
    s = s.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    s = s.replace(/^[A-Za-z0-9](?=[\u4e00-\u9fa5])/, "");
    s = s.replace(/([\u4e00-\u9fa5])\1+/g, "$1");

    let shopEndMatch = s.match(/^(.*?(?:旗舰店|专卖店|专营店|渔具店|钓具店|官方店))/);
    if (shopEndMatch) {
        return shopEndMatch[1];
    }

    let partialEndMatch = s.match(/^(.*?(?:旗舰|专卖|专营|渔具|钓具))/);
    if (partialEndMatch) {
        return partialEndMatch[1] + "店";
    }

    let officialMatch = s.match(/^([\u4e00-\u9fa5A-Za-z]{2,6}(?:官方|户外))/);
    if (officialMatch) {
        return officialMatch[1] + "旗舰店";
    }

    return s.slice(0, 10);
}

/**
 * 将验证为目标鱼竿的直播间与店名绑定！
 * 一旦绑定，后续该店所有新福袋直接通过左上角读取时间，无需再点开福袋验证奖品名称！
 */
function markRoomAsGoodPrizeBound(roomObj, rawShopTitle) {
    if (roomObj) {
        roomObj.isConfirmedRod = true;
        roomObj.isVerifiedGoodShop = true;
        roomObj.isBadPrize = false;
    }
    let key = extractDistinctShopKey(rawShopTitle || (roomObj ? roomObj.name : ""));
    if (key && key.length >= 2) {
        goodPrizeShopMap[key] = true;
        writeLog("🔗 已将[" + key + "]绑定为目标鱼竿店(后续免开窗验货)");
    }
}

/**
 * 检查该房间是否已经与目标礼品绑定（含模式B用户勾选的固定店铺 + 已验证过的店铺）
 */
function isShopBoundAsGoodPrize(roomObj, rawShopTitle) {
    if (!storage.get("bindShopPrize", true)) return false;
    // 模式B（指定名单模式）下，用户勾选的固定直播间默认直接视为已绑定的目标店铺！
    if (storage.get("patrolMode", "sequential") === "fixed") {
        return true;
    }
    if (roomObj && roomObj.isVerifiedGoodShop) {
        return true;
    }
    let checkStr = String(rawShopTitle || (roomObj ? roomObj.name : ""));
    if (!checkStr) return false;
    let key = extractDistinctShopKey(checkStr);
    if (key && goodPrizeShopMap[key]) {
        if (roomObj) {
            roomObj.isConfirmedRod = true;
            roomObj.isVerifiedGoodShop = true;
        }
        return true;
    }
    return false;
}

function markRoomAsBadPrize(roomObj, rawShopTitle) {
    let skipMinutes = storage.get("badPrizeSkipMin", 30);
    let expireAt = Date.now() + skipMinutes * 60 * 1000;
    if (roomObj) {
        roomObj.isBadPrize = true;
        roomObj.badPrizeUntil = expireAt;
        roomObj.lastCheckedAt = Date.now();
    }
    let key1 = extractDistinctShopKey(rawShopTitle || (roomObj ? roomObj.name : ""));
    if (key1 && key1.length >= 2) {
        badPrizeShopMap[key1] = expireAt;
        delete goodPrizeShopMap[key1];
        writeLog("已记入免检滑过[" + key1 + "](" + skipMinutes + "分内见名秒过)");
    }
}

function isRoomPermanentBadPrize(roomObj, rawShopTitle) {
    let now = Date.now();
    if (roomObj && roomObj.isBadPrize) {
        if (!roomObj.badPrizeUntil || roomObj.badPrizeUntil > now) {
            return true;
        } else {
            roomObj.isBadPrize = false;
            roomObj.badPrizeUntil = 0;
        }
    }
    let checkStr = String(rawShopTitle || (roomObj ? roomObj.name : ""));
    if (!checkStr) return false;
    let key = extractDistinctShopKey(checkStr);
    if (key && badPrizeShopMap[key]) {
        if (badPrizeShopMap[key] > now) {
            if (roomObj) {
                roomObj.isBadPrize = true;
                roomObj.badPrizeUntil = badPrizeShopMap[key];
            }
            return true;
        } else {
            delete badPrizeShopMap[key];
        }
    }
    return false;
}

function isOnLiveListPageFast(W, H) {
    let topCenter = recognizeRegion(Math.floor(W * 0.34), Math.floor(H * 0.038), Math.floor(W * 0.32), Math.floor(H * 0.055));
    for (let i = 0; i < topCenter.length; i++) {
        let t = topCenter[i].text;
        if (t.indexOf("正在直") !== -1 || t === "正在直播") {
            return true;
        }
    }
    return false;
}

function isLiveListAtTopFast(W, H) {
    let topRes = recognizeRegion(0, Math.floor(H * 0.09), Math.floor(W * 0.35), Math.floor(H * 0.065));
    for (let i = 0; i < topRes.length; i++) {
        let t = topRes[i].text;
        if (t.indexOf("直播中") !== -1 || t.indexOf("直播") !== -1) {
            return true;
        }
    }
    return false;
}

function isLiveListAtBottomFast(W, H) {
    let botRes = recognizeRegion(Math.floor(W * 0.25), Math.floor(H * 0.86), Math.floor(W * 0.50), Math.floor(H * 0.12));
    for (let i = 0; i < botRes.length; i++) {
        if (botRes[i].text.indexOf("没有更多") !== -1 || botRes[i].text.indexOf("暂时没有") !== -1) {
            return true;
        }
    }
    return false;
}

function scrollLiveListToTopGentle(W, H) {
    if (isLiveListAtTopFast(W, H)) return;
    writeLog("已到底部，温和滑回列表顶部...");
    for (let i = 0; i < 5; i++) {
        waitIfPaused();
        if (isLiveListAtTopFast(W, H)) break;
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.35), Math.floor(W * 0.5), Math.floor(H * 0.72), 550);
        sleepWithPauseCheck(850);
    }
}

function safeExitRoomToLiveList(W, H) {
    waitIfPaused();
    if (isOnLiveListPageFast(W, H)) {
        return true;
    }
    safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5, true);
    sleepWithPauseCheck(random(900, 1300));
    return isOnLiveListPageFast(W, H);
}

function isStrictRoomMatch(candidateText, roomObj) {
    if (!candidateText || !roomObj) return false;
    let rawClean = String(candidateText).replace(/\s+/g, "");
    let normCand = cleanAndNormalizeShopName(candidateText);
    let testStr = rawClean + " " + normCand;
    if (testStr.length < 2) return false;

    if (roomObj.name.indexOf("户外") === -1 && testStr.indexOf("户外") !== -1) {
        return false;
    }
    if (roomObj.name.indexOf("户外") !== -1 && testStr.indexOf("户外") === -1 && testStr.indexOf("官方") !== -1) {
        return false;
    }

    if (roomObj.name.indexOf("汉鼎") !== -1 && roomObj.name.indexOf("官方") !== -1) {
        if (testStr.indexOf("汉鼎抖音旗舰") !== -1 || testStr.indexOf("汉鼎官方") !== -1) {
            return true;
        }
    }

    let brand2 = roomObj.name.slice(0, 2);
    if (brand2 !== "汉鼎" && brand2.length === 2 && testStr.indexOf(brand2) !== -1) {
        return true;
    }

    let effectiveKey = sanitizeMatchKey(roomObj.name, roomObj.matchKey);
    let parts = effectiveKey.split("*").map(s => s.trim()).filter(s => s.length > 0);
    if (parts.length === 0) return false;

    let searchPos = 0;
    for (let i = 0; i < parts.length; i++) {
        let token = parts[i];
        let foundIdx = testStr.indexOf(token, searchPos);
        if (foundIdx === -1) return false;
        searchPos = foundIdx + token.length;
    }
    return true;
}

function extractDistinctShopKey(rawTitle) {
    let norm = cleanAndNormalizeShopName(rawTitle);
    if (!norm) return "";
    let s = norm.replace(/旗舰店|专卖店|专营店|官方店|渔具店|钓具店|直播间/g, "");
    if (s.length < 2) return norm.slice(0, 4);
    return s.slice(0, 4);
}

function isSameShopName(nameA, nameB) {
    if (!nameA || !nameB) return false;
    let cleanA = cleanAndNormalizeShopName(nameA);
    let cleanB = cleanAndNormalizeShopName(nameB);
    if (cleanA === cleanB) return true;

    if ((cleanA.indexOf("户外") !== -1) !== (cleanB.indexOf("户外") !== -1)) {
        return false;
    }

    let keyA = extractDistinctShopKey(cleanA);
    let keyB = extractDistinctShopKey(cleanB);
    if (keyA.length >= 2 && keyB.length >= 2) {
        if (keyA === keyB || cleanA.indexOf(keyB) !== -1 || cleanB.indexOf(keyA) !== -1) {
            return true;
        }
    }
    return false;
}

function findExistingRoomIndex(candidateName, activeRooms) {
    if (!candidateName) return -1;
    for (let i = 0; i < activeRooms.length; i++) {
        if (isSameShopName(candidateName, activeRooms[i].name) || isStrictRoomMatch(candidateName, activeRooms[i])) {
            return i;
        }
    }
    return -1;
}

function generateRandomJoinSec() {
    let minS = storage.get("joinMinSec", 55);
    let maxS = storage.get("joinMaxSec", 59);
    return random(minS, maxS);
}

function createRoomEntry(slotIdx, name, matchKey) {
    let cleanTitle = cleanAndNormalizeShopName(name) || name;
    let isBoundGood = isShopBoundAsGoodPrize(null, cleanTitle);
    let entry = {
        slotIdx: slotIdx,
        name: cleanTitle,
        matchKey: sanitizeMatchKey(cleanTitle, matchKey),
        currentBagEndAt: 0,
        targetJoinSec: generateRandomJoinSec(),
        inspectedBagId: "",
        isConfirmedRod: isBoundGood,
        isVerifiedGoodShop: isBoundGood,
        lastBagX: 0,
        lastBagY: 0,
        isJoined: false,
        isBadPrize: false,
        badPrizeUntil: 0,
        lastWinBagId: "",
        lastEnterAt: 0,
        lastCheckedAt: 0,
        noBagPolls: 0,
        wrongRoomStrikes: 0,
        failEnterCount: 0,
        isLive: true
    };
    isRoomPermanentBadPrize(entry, cleanTitle);
    return entry;
}

function initActiveRoomsByMode() {
    let mode = storage.get("patrolMode", "sequential");
    if (mode === "dynamic" || mode === "sequential") return [];

    let list = [];
    for (let i = 0; i < 6; i++) {
        let cfg = getFixedRoomCfg(i);
        if (cfg && cfg.enabled) {
            let entry = createRoomEntry(i, cfg.name, cfg.matchKey);
            if (storage.get("bindShopPrize", true)) {
                entry.isConfirmedRod = true;
                entry.isVerifiedGoodShop = true;
            }
            list.push(entry);
        }
    }
    if (list.length === 0) {
        let c0 = getFixedRoomCfg(0);
        let entry0 = createRoomEntry(0, c0.name, c0.matchKey);
        if (storage.get("bindShopPrize", true)) {
            entry0.isConfirmedRod = true;
            entry0.isVerifiedGoodShop = true;
        }
        list.push(entry0);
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

function sniffCurrentRoomFast(W, H, activeRooms) {
    if (isOnLiveListPageFast(W, H)) {
        return { isListPage: true, matchedIdx: -1, displayTitle: "正在直播列表", rawCleanTitle: "" };
    }

    let roiL = Math.floor(W * 0.130);
    let roiT = Math.floor(H * 0.038);
    let roiW = Math.floor(W * 0.330);
    let roiH = Math.floor(H * 0.032);

    let res = recognizeRegion(roiL, roiT, roiW, roiH);
    let titleParts = [];
    for (let i = 0; i < res.length; i++) {
        let t = res[i].text;
        if (t.indexOf("抖音旗舰") !== -1 || t.indexOf("关注的店") !== -1 || t.indexOf("互关") !== -1 ||
            t.indexOf("销量") !== -1 || t.indexOf("搜过") !== -1 || t.indexOf("口碑") !== -1 ||
            t.indexOf("涨粉") !== -1 || t.indexOf("好评") !== -1 || t.indexOf("服务") !== -1 ||
            t.indexOf("正在直") !== -1 || t.indexOf("回购") !== -1) {
            continue;
        }
        titleParts.push(t);
    }

    let cleanName = cleanAndNormalizeShopName(titleParts.join(""));

    if (cleanName.length >= 2) {
        let existIdx = findExistingRoomIndex(cleanName, activeRooms);
        if (existIdx !== -1) {
            if (cleanName.length > activeRooms[existIdx].name.length && cleanName.indexOf("店") !== -1) {
                activeRooms[existIdx].name = cleanName;
            }
            return { isListPage: false, matchedIdx: existIdx, displayTitle: activeRooms[existIdx].name, rawCleanTitle: cleanName };
        }
    }

    return { isListPage: false, matchedIdx: -1, displayTitle: cleanName, rawCleanTitle: cleanName };
}

function checkIsStreamClosedFast(W, H) {
    let midRes = recognizeRegion(Math.floor(W * 0.25), Math.floor(H * 0.40), Math.floor(W * 0.50), Math.floor(H * 0.20));
    for (let i = 0; i < midRes.length; i++) {
        let t = midRes[i].text;
        if (t.indexOf("直播已结束") !== -1 || t.indexOf("已下播") !== -1) {
            return true;
        }
    }
    return false;
}

function isFudaiPopupAlreadyOpen(W, H) {
    let popTop = Math.floor(H * 0.48);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.48));
    for (let i = 0; i < res.length; i++) {
        let t = res[i].text;
        if (t.indexOf("超级福袋") !== -1 || t.indexOf("福袋奖品") !== -1 ||
            t.indexOf("后开奖") !== -1 || t.indexOf("一键发表评论") !== -1 ||
            t.indexOf("福袋任务") !== -1 || t.indexOf("请勿离开直播间") !== -1) {
            return true;
        }
    }
    return false;
}

// ==================== 6. 【单调递减时间防跳变锁 + 福袋坐标记忆 + 59秒零延迟狙击】 ====================

/**
 * 【解决“59秒不点、等到43秒才点”的核心函数：单调递减时间防跳变同步器】
 * 1. 记住福袋图标坐标 (lastBagX, lastBagY)，确保到 59 秒那一刻即使图标正在翻滚动画也能直接点击该坐标！
 * 2. 防“福”字粘连跳变锁：
 *    - 如果当前房间还没有有效倒计时(currentBagEndAt <= now)，直接采纳 topBag.remainSec；
 *    - 如果当前房间已经在倒计时中(expectedRem > 0)，由于倒计时只可能往下走，
 *      若某帧 OCR 因“福”字粘连把 00:59 误读成了 08:59 (topBag.remainSec > expectedRem + 10)，
 *      直接判定为“福”字干扰噪点并丢弃，绝不把 59 秒重置回 8 分钟！
 */
function syncRoomFromTopLeftTag(roomObj, topBag) {
    if (!roomObj || !topBag) return;

    // 永远记住最新一次看到的福袋中心坐标，供59秒零延迟点击使用
    if (topBag.x > 10 && topBag.y > 10) {
        roomObj.lastBagX = topBag.x;
        roomObj.lastBagY = topBag.y;
    }

    let now = Date.now();
    let expectedRem = roomObj.currentBagEndAt > now ? Math.round((roomObj.currentBagEndAt - now) / 1000) : 0;

    if (topBag.remainSec > 2) {
        if (expectedRem <= 0) {
            // 首次建立倒计时基准
            roomObj.currentBagEndAt = now + topBag.remainSec * 1000;
        } else {
            let diff = topBag.remainSec - expectedRem;
            // 允许向下校准或 ±8秒 内的微调；严禁在倒计时期间向上跳变超过 10 秒（彻底免疫“福”字粘连误读！）
            if (diff <= 8 && diff >= -25) {
                roomObj.currentBagEndAt = now + topBag.remainSec * 1000;
            }
        }
    }

    // 若该店铺已绑定为目标鱼竿店铺，直接标记为 isConfirmedRod = true，无需开窗验货！
    if (isShopBoundAsGoodPrize(roomObj, roomObj.name)) {
        roomObj.isConfirmedRod = true;
        roomObj.isVerifiedGoodShop = true;
    }

    let tagStr = String(topBag.tag || "");
    if (tagStr.indexOf("已参") !== -1 || tagStr.indexOf("成功") !== -1) {
        if (!roomObj.isJoined) {
            roomObj.isJoined = true;
            writeLog("左上角图标实时验证：[" + roomObj.name + "] 已参与");
        }
    } else if (tagStr.indexOf("待参") !== -1) {
        if (roomObj.isJoined) {
            roomObj.isJoined = false;
            writeLog("左上角图标实时验证：[" + roomObj.name + "] 仍为待参与，准备补报");
        }
    }
}

/**
 * 零延迟点击左上角福袋并立即报名（优先使用当前帧福袋坐标，若当前帧恰逢图标翻滚则直接点击已记忆的 lastBagX, lastBagY！）
 */
function clickBagAndJoinZeroDelay(W, H, curRoom, topBagNow, stayThresholdSec) {
    if (isFudaiPopupAlreadyOpen(W, H)) {
        inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
        refreshStatUI();
        return;
    }

    let clickX = (topBagNow && topBagNow.x > 10) ? topBagNow.x : curRoom.lastBagX;
    let clickY = (topBagNow && topBagNow.y > 10) ? topBagNow.y : curRoom.lastBagY;

    if (!clickX || clickX <= 10) {
        let bagScan = findTopLeftFudai(W, H, 0);
        if (bagScan) {
            clickX = bagScan.x;
            clickY = bagScan.y;
            curRoom.lastBagX = clickX;
            curRoom.lastBagY = clickY;
        } else {
            // 终极保底：默认点击左上角第1/2槽位交界处
            clickX = Math.floor(W * 0.10);
            clickY = Math.floor(H * 0.145);
        }
    }

    writeLog("⚡ 压哨时间到！零延迟点击福袋坐标(" + clickX + "," + clickY + ")报名！");
    safeClick(clickX, clickY, 5, true);
    let out = inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
    if (out === "MISCLICKED_COUPON") {
        let rightBag = findTopLeftFudai(W, H, clickX + Math.floor(W * 0.06));
        if (rightBag) {
            curRoom.lastBagX = rightBag.x;
            curRoom.lastBagY = rightBag.y;
            safeClick(rightBag.x, rightBag.y, 5, true);
            inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
        }
    }
    refreshStatUI();
}

function runModeCSequentialEngine() {
    let W = device.width;
    let H = device.height;
    let maxRoomsX = storage.get("dynamicMaxN", 6);
    let stayThresholdSec = storage.get("stayThresholdSec", 65);
    let enterWaitSec = storage.get("enterWaitSec", 12);

    let patrolList = [];
    let curPos = 0;
    let dir = 1;
    let lastFoundBagGlobalAt = Date.now();

    if (isOnLiveListPageFast(W, H)) {
        writeLog("模式C：自动点击进入第1个开播直播间");
        safeClick(Math.floor(W * 0.25), Math.floor(H * 0.32), 10, true);
        sleepWithPauseCheck(1200);
    }

    while (true) {
        waitIfPaused();

        let maxIdleMs = storage.get("maxIdleMin", 15) * 60 * 1000;
        if (Date.now() - lastFoundBagGlobalAt > maxIdleMs) {
            writeLog("连续 " + storage.get("maxIdleMin", 15) + " 分钟无目标福袋，停止巡查");
            updateRightSideFloaty("超时停止", patrolList, "超时无福袋");
            if (storage.get("autoHome", false)) home();
            break;
        }

        let sniff = sniffCurrentRoomFast(W, H, patrolList);
        if (sniff.isListPage) {
            safeClick(Math.floor(W * 0.25), Math.floor(H * 0.32), 10, true);
            sleepWithPauseCheck(1200);
            continue;
        }
        if (!sniff.rawCleanTitle || sniff.rawCleanTitle.length < 2) {
            sleepWithPauseCheck(300);
            sniff = sniffCurrentRoomFast(W, H, patrolList);
        }
        let actualName = sniff.rawCleanTitle || ("直播间" + (curPos + 1));

        if (checkIsStreamClosedFast(W, H)) {
            writeLog("检测到[" + actualName + "]直播已结束，移出列表");
            if (curPos < patrolList.length) {
                patrolList.splice(curPos, 1);
            }
            updateRightSideFloaty("已下播移除", patrolList, "房间下播移出");
            let stepAfterClose = stepSlideAndSyncQueue(W, H, patrolList, Math.max(0, curPos - 1), dir, maxRoomsX);
            curPos = stepAfterClose.newPos;
            dir = stepAfterClose.newDir;
            continue;
        }

        let globalExistIdx = findExistingRoomIndex(actualName, patrolList);
        if (patrolList.length === 0) {
            let firstRoom = createRoomEntry(0, actualName, extractDistinctShopKey(actualName) + "*");
            patrolList.push(firstRoom);
            curPos = 0;
        } else if (globalExistIdx !== -1) {
            curPos = globalExistIdx;
            if (actualName.indexOf("直播间") === -1 && actualName.length >= patrolList[curPos].name.length) {
                patrolList[curPos].name = actualName;
            }
        } else if (curPos >= patrolList.length) {
            let nr = createRoomEntry(patrolList.length, actualName, extractDistinctShopKey(actualName) + "*");
            patrolList.push(nr);
            curPos = patrolList.length - 1;
        } else if (actualName.indexOf("直播间") === -1) {
            patrolList[curPos].name = actualName;
        }

        let curRoom = patrolList[curPos];
        curRoom.lastEnterAt = Date.now();
        if (isShopBoundAsGoodPrize(curRoom, curRoom.name)) {
            curRoom.isConfirmedRod = true;
            curRoom.isVerifiedGoodShop = true;
        }
        updateRightSideFloaty(curRoom.name, patrolList, "位置:" + (curPos + 1) + "/" + maxRoomsX);

        if (isFudaiPopupAlreadyOpen(W, H)) {
            writeLog("检测到福袋弹窗已打开，立即处理！");
            lastFoundBagGlobalAt = Date.now();
            inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
            refreshStatUI();
        } else {
            if (isRoomPermanentBadPrize(curRoom, actualName)) {
                writeLog("[" + curRoom.name + "]为已知非目标礼品房，见名秒滑过！");
                updateRightSideFloaty(curRoom.name, patrolList, "非目标房秒滑过");
                let nextStep = advanceToNextRoomInModeC(W, H, patrolList, curPos, dir, maxRoomsX, stayThresholdSec);
                curPos = nextStep.newPos;
                dir = nextStep.newDir;
                continue;
            }

            let urgentIdxNow = findUrgentRoomInModeC(patrolList, curPos, stayThresholdSec);
            if (urgentIdxNow !== -1 && urgentIdxNow !== curPos) {
                let targetDir = urgentIdxNow > curPos ? 1 : -1;
                writeLog("⚡ 急件直达：[" + patrolList[urgentIdxNow].name + "]即将开奖，免检快滑赶回！");
                updateRightSideFloaty(curRoom.name, patrolList, "快滑赶往:" + patrolList[urgentIdxNow].name);
                let fastRes = stepSlideAndSyncQueue(W, H, patrolList, curPos, targetDir, maxRoomsX);
                curPos = fastRes.newPos;
                dir = fastRes.newDir;
                continue;
            }

            let topBag = waitBagFastInModeC(curRoom, patrolList, W, H, enterWaitSec, stayThresholdSec);

            if (topBag) {
                lastFoundBagGlobalAt = Date.now();
                curRoom.noBagPolls = 0;
                curRoom.lastCheckedAt = Date.now();

                syncRoomFromTopLeftTag(curRoom, topBag);

                if (curRoom.currentBagEndAt > 0 && Date.now() > curRoom.currentBagEndAt + 4000) {
                    resetRoomBagState(curRoom);
                }

                let remNow = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 999;
                let shouldJoinNow = !curRoom.isJoined && !curRoom.isBadPrize &&
                                    (storage.get("joinImmediately", false) || (remNow <= curRoom.targetJoinSec && remNow > 1));

                // 【核心优化：店名绑定免验奖品】
                // 如果该店铺已经绑定为目标鱼竿店(curRoom.isVerifiedGoodShop)，且左上角已经读出了时间(currentBagEndAt > now)，
                // 在未到 59 秒压哨时间前，绝不点开福袋弹窗验货！只有未绑定过的陌生店、或只看到“待参与”没读出时间、或已到59秒要报名时才点开！
                let needOpen = (!curRoom.isVerifiedGoodShop && !curRoom.isConfirmedRod) ||
                               (curRoom.currentBagEndAt <= Date.now()) ||
                               shouldJoinNow;

                if (needOpen) {
                    updateRightSideFloaty(curRoom.name, patrolList, shouldJoinNow ? "到点秒开报名!" : "首次开窗验奖品");
                    clickBagAndJoinZeroDelay(W, H, curRoom, topBag, stayThresholdSec);
                } else {
                    writeLog("[" + curRoom.name + "] 已绑定鱼竿店，直读左上角时间 " + remNow + "s (免开窗)");
                }
            } else {
                curRoom.noBagPolls += 1;
                curRoom.lastCheckedAt = Date.now();
                resetRoomBagState(curRoom);
                updateRightSideFloaty(curRoom.name, patrolList, "当前无福袋");
            }
        }

        let remSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;

        if (!curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= Math.max(stayThresholdSec, curRoom.targetJoinSec + 10))) {
            writeLog("[" + curRoom.name + "] 剩余 " + remSec + "s，留原地精准狙击/等开奖");
            stayAndWaitDrawInModeC(W, H, curRoom, patrolList, stayThresholdSec);
            continue;
        }

        if (!curRoom.isBadPrize && remSec > stayThresholdSec && shouldParkInCurrentRodRoom(patrolList, curPos, maxRoomsX)) {
            parkBrieflyInRodRoom(W, H, curRoom, patrolList, stayThresholdSec, 25);
            continue;
        }

        let nextStep = advanceToNextRoomInModeC(W, H, patrolList, curPos, dir, maxRoomsX, stayThresholdSec);
        curPos = nextStep.newPos;
        dir = nextStep.newDir;
    }
}

function shouldParkInCurrentRodRoom(patrolList, curPos, maxRoomsX) {
    if (patrolList.length < maxRoomsX) return false;
    let now = Date.now();
    let curRoom = patrolList[curPos];
    if (!curRoom || curRoom.isBadPrize || curRoom.currentBagEndAt <= now) return false;
    let curRem = (curRoom.currentBagEndAt - now) / 1000;

    for (let i = 0; i < patrolList.length; i++) {
        if (i === curPos) continue;
        let r = patrolList[i];
        if (!r.isLive || isRoomPermanentBadPrize(r)) continue;
        if (r.lastCheckedAt === 0) return false;
        if (r.currentBagEndAt <= now && (now - r.lastCheckedAt > 40000)) return false;
        if (r.currentBagEndAt > now && ((r.currentBagEndAt - now) / 1000) < curRem - 10) {
            return false;
        }
    }
    return true;
}

function parkBrieflyInRodRoom(W, H, curRoom, patrolList, stayThresholdSec, maxParkSec) {
    let start = Date.now();
    while ((Date.now() - start) < maxParkSec * 1000) {
        waitIfPaused();
        let rem = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;
        if (rem <= Math.max(stayThresholdSec, curRoom.targetJoinSec + 12)) break;

        let topBag = findTopLeftFudai(W, H, 0);
        if (topBag) {
            syncRoomFromTopLeftTag(curRoom, topBag);
        }

        humanBurstLike(curRoom);
        updateRightSideFloaty(curRoom.name, patrolList, "驻留验证(" + rem + "s)");
        sleepWithPauseCheck(900);
    }
}

function advanceToNextRoomInModeC(W, H, patrolList, curPos, dir, maxRoomsX, stayThresholdSec) {
    let urgentIdx = findUrgentRoomInModeC(patrolList, curPos, stayThresholdSec);
    if (urgentIdx !== -1 && urgentIdx !== curPos) {
        let targetDir = urgentIdx > curPos ? 1 : -1;
        return stepSlideAndSyncQueue(W, H, patrolList, curPos, targetDir, maxRoomsX);
    }

    if (dir === 1 && curPos >= maxRoomsX - 1) {
        dir = -1;
    } else if (dir === -1 && curPos <= 0) {
        let sf = sniffCurrentRoomFast(W, H, patrolList);
        if (patrolList.length > 0 && sf.rawCleanTitle && !isSameShopName(sf.rawCleanTitle, patrolList[0].name)) {
            writeLog("计数已到1号但画面为[" + sf.rawCleanTitle + "]，继续向上补滑找回1号房[" + patrolList[0].name + "]");
            return forceSlideUpToAnchorRoom1(W, H, patrolList, maxRoomsX);
        }
        dir = 1;
    }

    return stepSlideAndSyncQueue(W, H, patrolList, curPos, dir, maxRoomsX);
}

function forceSlideUpToAnchorRoom1(W, H, patrolList, maxRoomsX) {
    let targetRoom1Name = patrolList[0].name;
    let lastSeenName = "";

    for (let retry = 1; retry <= 4; retry++) {
        waitIfPaused();
        closeBottomPopupSafely(W, H);
        let sx = Math.floor(W * 0.5) + random(-25, 25);
        let ex = Math.floor(W * 0.5) + random(-25, 25);
        swipe(sx, Math.floor(H * 0.18), ex, Math.floor(H * 0.84), 480);
        sleepWithPauseCheck(850);

        let sf = sniffCurrentRoomFast(W, H, patrolList);
        let curName = sf.rawCleanTitle || "";
        if (curName && isSameShopName(curName, targetRoom1Name)) {
            writeLog("✅ 已精准锚定回到1号房: " + targetRoom1Name);
            return { newPos: 0, newDir: 1 };
        }
        if (curName && curName === lastSeenName && retry >= 2) {
            writeLog("已达关注流物理最顶端[" + curName + "]，校准为1号房");
            patrolList[0].name = curName;
            return { newPos: 0, newDir: 1 };
        }
        if (curName) lastSeenName = curName;
    }
    return { newPos: 0, newDir: 1 };
}

function performVerifiedSwipe(W, H, dir, prevName, patrolList) {
    let actualName = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
        waitIfPaused();
        if (attempt > 1) {
            closeBottomPopupSafely(W, H);
            sleepWithPauseCheck(350);
        }

        let sx = Math.floor(W * 0.5) + random(-25, 25);
        let ex = Math.floor(W * 0.5) + random(-25, 25);
        let duration = (attempt === 1) ? random(340, 440) : 500;

        if (dir === 1) {
            swipe(sx, Math.floor(H * 0.82), ex, Math.floor(H * 0.18), duration);
        } else {
            swipe(sx, Math.floor(H * 0.18), ex, Math.floor(H * 0.82), duration);
        }

        sleepWithPauseCheck(attempt === 1 ? 650 : 850);
        let sniff = sniffCurrentRoomFast(W, H, patrolList);
        if (!sniff.rawCleanTitle || sniff.rawCleanTitle.length < 2) {
            sleepWithPauseCheck(400);
            sniff = sniffCurrentRoomFast(W, H, patrolList);
        }
        actualName = sniff.rawCleanTitle || "";

        if (!prevName || (actualName && !isSameShopName(actualName, prevName))) {
            return { moved: true, actualName: actualName };
        }
        writeLog("滑动未翻页(仍在" + prevName + ")，关闭潜在弹窗并执行第" + (attempt + 1) + "次补滑...");
    }

    return { moved: false, actualName: actualName };
}

function stepSlideAndSyncQueue(W, H, patrolList, curPos, dir, maxRoomsX) {
    waitIfPaused();
    let prevName = (curPos >= 0 && curPos < patrolList.length) ? patrolList[curPos].name : "";

    let statusHint = (dir === 1) ? ("下滑至第" + (curPos + 2) + "间..") : ("上滑回第" + curPos + "间..");
    updateRightSideFloaty(prevName, patrolList, statusHint);

    let swipeRes = performVerifiedSwipe(W, H, dir, prevName, patrolList);
    let actualName = swipeRes.actualName;

    if (checkIsStreamClosedFast(W, H)) {
        let closedPos = curPos + dir;
        if (closedPos >= 0 && closedPos < patrolList.length) {
            writeLog("[" + patrolList[closedPos].name + "]已关播，列表自动向上递增对齐");
            patrolList.splice(closedPos, 1);
        }
        return stepSlideAndSyncQueue(W, H, patrolList, Math.max(0, Math.min(curPos, patrolList.length - 1)), dir, maxRoomsX);
    }

    if (!swipeRes.moved) {
        if (dir === -1) {
            if (curPos > 0) {
                writeLog("已达关注流物理最顶部，前 " + curPos + " 间已关播，当前房递增为1号房");
                patrolList.splice(0, curPos);
            }
            return { newPos: 0, newDir: 1 };
        } else {
            if (curPos + 1 < patrolList.length) {
                writeLog("已达关注流物理最底部，清理尾部关播房并调头向上");
                patrolList.splice(curPos + 1);
            }
            return { newPos: curPos, newDir: -1 };
        }
    }

    let existingIdx = findExistingRoomIndex(actualName, patrolList);

    if (dir === -1) {
        let expectedPos = Math.max(0, curPos - 1);
        if (existingIdx !== -1) {
            if (existingIdx < curPos - 1) {
                let removedCount = curPos - existingIdx - 1;
                writeLog("检测到上方中间 " + removedCount + " 个房间已关闭，列表位置自动向上递增对齐！");
                patrolList.splice(existingIdx + 1, removedCount);
            }
            return { newPos: existingIdx, newDir: (existingIdx === 0 ? 1 : -1) };
        }

        if (expectedPos === 0 && patrolList.length > 0 && actualName && !isSameShopName(actualName, patrolList[0].name)) {
            return forceSlideUpToAnchorRoom1(W, H, patrolList, maxRoomsX);
        }
        if (expectedPos < patrolList.length && actualName) {
            patrolList[expectedPos].name = actualName;
            patrolList[expectedPos].matchKey = extractDistinctShopKey(actualName) + "*";
            isRoomPermanentBadPrize(patrolList[expectedPos], actualName);
        }
        return { newPos: expectedPos, newDir: (expectedPos === 0 ? 1 : -1) };
    }

    let nextPos = curPos + 1;
    if (existingIdx !== -1) {
        if (existingIdx > nextPos) {
            let removedCount = existingIdx - nextPos;
            writeLog("检测到第 " + (nextPos + 1) + " 号房已关闭，后续房间自动向上递增对齐！");
            patrolList.splice(nextPos, removedCount);
            let nextDir = (nextPos >= maxRoomsX - 1) ? -1 : 1;
            return { newPos: nextPos, newDir: nextDir };
        }
        let nextDir = (existingIdx >= maxRoomsX - 1) ? -1 : 1;
        return { newPos: existingIdx, newDir: nextDir };
    }

    let roomTitle = actualName || ("直播间" + (nextPos + 1));
    if (nextPos < patrolList.length) {
        patrolList[nextPos] = createRoomEntry(nextPos, roomTitle, extractDistinctShopKey(roomTitle) + "*");
        let nextDir = (nextPos >= maxRoomsX - 1) ? -1 : 1;
        return { newPos: nextPos, newDir: nextDir };
    } else {
        let newEntry = createRoomEntry(patrolList.length, roomTitle, extractDistinctShopKey(roomTitle) + "*");
        patrolList.push(newEntry);
        let newIdx = patrolList.length - 1;
        let nextDir = (newIdx >= maxRoomsX - 1) ? -1 : 1;
        return { newPos: newIdx, newDir: nextDir };
    }
}

function waitBagFastInModeC(curRoom, patrolList, W, H, maxWaitSec, stayThresholdSec) {
    if (isRoomPermanentBadPrize(curRoom)) return null;

    let waitSec = (curRoom.lastCheckedAt > 0 && curRoom.currentBagEndAt === 0) ? Math.min(6, maxWaitSec) : maxWaitSec;
    let start = Date.now();

    while ((Date.now() - start) < waitSec * 1000) {
        waitIfPaused();

        if (isFudaiPopupAlreadyOpen(W, H)) {
            return { x: Math.floor(W * 0.10), y: Math.floor(H * 0.14), remainSec: 0, tag: "弹窗已开", alreadyOpen: true };
        }

        let bag = findTopLeftFudai(W, H, 0);
        if (bag) {
            return bag;
        }

        let urgentIdx = findUrgentRoomInModeC(patrolList, -1, stayThresholdSec);
        if (urgentIdx !== -1 && patrolList[urgentIdx].name !== curRoom.name) {
            writeLog("其他房[" + patrolList[urgentIdx].name + "]进入紧急窗口，中断当前等待！");
            return null;
        }

        if (curRoom.name.indexOf("直播间") === 0) {
            let sf = sniffCurrentRoomFast(W, H, patrolList);
            if (sf.rawCleanTitle && sf.rawCleanTitle.length >= 2) {
                curRoom.name = sf.rawCleanTitle;
                if (isRoomPermanentBadPrize(curRoom, curRoom.name)) return null;
            }
        }

        let elapsed = ((Date.now() - start) / 1000).toFixed(0);
        updateRightSideFloaty(curRoom.name, patrolList, "速扫福袋(" + elapsed + "/" + waitSec + "s)");
        sleepWithPauseCheck(400);
    }
    return null;
}

/**
 * 弹窗内礼品检查、店名永久绑定与报名执行
 */
function inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec) {
    sleepWithPauseCheck(450);

    let popTop = Math.floor(H * 0.45);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.53));
    if (!res || res.length === 0) return "EMPTY";

    let fullPopupText = "";
    let prizeAreaText = "";

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        let absY = res[i].bounds.centerY() + popTop;
        fullPopupText += txt + " ";

        if (absY >= H * 0.52 && absY <= H * 0.78) {
            prizeAreaText += txt + " ";
        }
        let m = txt.match(/(\d{1,2})\s*[:：.]\s*(\d{2})/);
        if (m) {
            let mm = parseInt(m[1]);
            let ss = parseInt(m[2]);
            if (mm <= 20 && ss < 60 && (mm * 60 + ss > 0)) {
                curRoom.currentBagEndAt = Date.now() + (mm * 60 + ss) * 1000;
            }
        }
    }

    let isFudaiPopup = (fullPopupText.indexOf("福袋") !== -1 || fullPopupText.indexOf("后开奖") !== -1 ||
                        fullPopupText.indexOf("发表评论") !== -1 || fullPopupText.indexOf("任务已完成") !== -1 ||
                        fullPopupText.indexOf("请勿离开") !== -1 || fullPopupText.indexOf("0元带走") !== -1 ||
                        fullPopupText.indexOf("参考价值") !== -1 || fullPopupText.indexOf("免费购") !== -1);

    if (!isFudaiPopup) {
        writeLog("检测到非福袋弹窗(如优惠券)，立即自动关闭！");
        closeBottomPopupSafely(W, H);
        return "MISCLICKED_COUPON";
    }

    curRoom.inspectedBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
    curRoom.lastCheckedAt = Date.now();

    if (fullPopupText.indexOf("任务已完成") !== -1 || fullPopupText.indexOf("请勿离开直播间") !== -1 || fullPopupText.indexOf("失去抽奖资格") !== -1) {
        if (!curRoom.isJoined) {
            curRoom.isJoined = true;
            markRoomAsGoodPrizeBound(curRoom, curRoom.name);
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("弹窗核实已报名 [" + curRoom.name + "]，统计+1");
        }
        closeBottomPopupSafely(W, H);
        return "ALREADY_JOINED";
    }

    // 若尚未绑定过该店铺，验证一次奖品名称；验证通过后立即与店名永久绑定！
    if (storage.get("onlyTargetPrize", true) && !curRoom.isVerifiedGoodShop) {
        let combinedPrizeCheck = prizeAreaText + " " + fullPopupText;
        if (!checkIsTargetPrize(combinedPrizeCheck)) {
            markRoomAsBadPrize(curRoom, curRoom.name);
            writeLog("[" + curRoom.name + "] 非目标礼品(" + prizeAreaText.trim().slice(0, 10) + ")，后续见名秒滑过");
            closeBottomPopupSafely(W, H);
            return "BAD_PRIZE";
        } else {
            markRoomAsGoodPrizeBound(curRoom, curRoom.name);
            writeLog("✅ 确认为目标鱼竿并绑定店铺: " + curRoom.name);
        }
    } else {
        markRoomAsGoodPrizeBound(curRoom, curRoom.name);
    }

    let allowFanClub = storage.get("autoJoinFanClub", false);
    if (!allowFanClub && isFanClubRequiredAndUnmet(res, fullPopupText)) {
        markRoomAsBadPrize(curRoom, curRoom.name);
        writeLog("需加入粉丝团(开关未开)，记入免检秒滑过");
        closeBottomPopupSafely(W, H);
        return "BAD_PRIZE";
    }

    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;
    let joinImmediately = storage.get("joinImmediately", false);

    // 若开启了立即报名，或剩余时间已进入 targetJoinSec (如 <= 59秒)，立即点击底部粉红大按钮“一键发表评论”！
    if (joinImmediately || remainSec <= curRoom.targetJoinSec || remainSec === 0) {
        executeJoinInsidePopup(W, H, popTop, res, curRoom, remainSec, allowFanClub);
        return "JOINED_NOW";
    }

    writeLog("[" + curRoom.name + "] 已绑定鱼竿店，剩余 " + remainSec + "s (定于" + curRoom.targetJoinSec + "s秒报)，收起弹窗");
    closeBottomPopupSafely(W, H);
    return "RECORDED_LONG";
}

/**
 * 【解决“59秒不点、等到43秒才点”的零延迟压哨守候循环】：
 * 1. 当未报名且剩余时间进入 (targetJoinSec + 15s) 内时，完全禁止点赞、禁止扫中间弹窗，每 0.25 秒极速看一次表；
 * 2. 一旦 Date.now() 跨入 targetJoinSec (如 59.0 秒)，0 毫秒延迟立即调用 clickBagAndJoinZeroDelay 点击已记忆的福袋坐标！
 */
function stayAndWaitDrawInModeC(W, H, curRoom, patrolList, stayThresholdSec) {
    while (true) {
        waitIfPaused();

        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;

        // 1. 【最高优先级：到点零延迟秒点福袋报名！】
        // 只要还没报名，且内存倒计时已经 <= targetJoinSec (例如 <= 59秒)，不要做任何多余的OCR扫描，直接点击福袋坐标报名！
        if (!curRoom.isJoined && (storage.get("joinImmediately", false) || (remSec <= curRoom.targetJoinSec && remSec > 0))) {
            updateRightSideFloaty(curRoom.name, patrolList, "⚡" + remSec + "s秒点报名!");
            clickBagAndJoinZeroDelay(W, H, curRoom, null, stayThresholdSec);
            continue;
        }

        // 2. 只有当倒计时接近开奖 (remSec <= 5秒) 时，才去扫描居中“未中奖/我知道了”弹窗（平时绝不空耗OCR！）
        if (remSec <= 5) {
            let popRes = checkAndClearResultPopup(W, H, curRoom);
            if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
                writeLog("[" + curRoom.name + "] 本轮结果弹窗已秒关，等待 5s 看是否连发新福袋");
                updateRightSideFloaty(curRoom.name, patrolList, "开奖完毕等新袋");
                sleepWithPauseCheck(4500);
                break;
            }
            if (remSec <= 0 && (now - curRoom.currentBagEndAt > 5500)) {
                checkAndClearResultPopup(W, H, curRoom);
                resetRoomBagState(curRoom);
                break;
            }
        }

        // 3. 若距离压哨报名点只剩不到 12 秒（例如 71s -> 59s），进入“0.25秒极速看表静默狙击态”，不跑重度OCR、不点赞！
        if (!curRoom.isJoined && remSec > curRoom.targetJoinSec && remSec <= curRoom.targetJoinSec + 12) {
            updateRightSideFloaty(curRoom.name, patrolList, "狙击准备:" + remSec + "s(目标" + curRoom.targetJoinSec + "s)");
            sleepWithPauseCheck(250);
            continue;
        }

        // 4. 其它时间（比如已经报名完在等开奖，或者距离压哨还早），每秒轻量同步一次左上角福袋坐标与状态
        let topBag = findTopLeftFudai(W, H, 0);
        if (topBag) {
            syncRoomFromTopLeftTag(curRoom, topBag);
        }

        humanBurstLike(curRoom);
        let st = curRoom.isJoined ? ("已参与等开奖:" + remSec + "s") : ("守候压哨:" + remSec + "s");
        updateRightSideFloaty(curRoom.name, patrolList, st);
        sleepWithPauseCheck(800);
    }
}

function findUrgentRoomInModeC(patrolList, curPos, stayThresholdSec) {
    let now = Date.now();
    let bestIdx = -1;
    let minRem = 9999;

    for (let i = 0; i < patrolList.length; i++) {
        let r = patrolList[i];
        if (!r.isLive || isRoomPermanentBadPrize(r)) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            if (rem > 8 && rem <= Math.max(stayThresholdSec, r.targetJoinSec) + 15 && rem < minRem) {
                minRem = rem;
                bestIdx = i;
            }
        }
    }
    return bestIdx;
}

// ==================== 7. 模式B与模式A引擎（同步升级59秒零延迟狙击与店名绑定免验） ====================

function runPatrolEngine() {
    let W = device.width;
    let H = device.height;
    let isDynamicMode = (storage.get("patrolMode", "fixed") === "dynamic");
    let targetMaxN = isDynamicMode ? storage.get("dynamicMaxN", 6) : 6;
    let enterWaitSec = storage.get("enterWaitSec", 12);
    let stayThresholdSec = storage.get("stayThresholdSec", 65);
    let activeRooms = initActiveRoomsByMode();
    let curIdx = 0;
    let curSniffedTitle = activeRooms.length > 0 ? activeRooms[0].name : "识别店名中..";

    const SWITCH_COOLDOWN_MS = 10000;
    let lastSwitchAt = 0;
    let lastFoundBagGlobalAt = Date.now();

    if (!isOnLiveListPageFast(W, H)) {
        waitRoomReadyPatiently("", activeRooms, W, H, enterWaitSec);
    }

    while (true) {
        waitIfPaused();

        let maxIdleMs = storage.get("maxIdleMin", 15) * 60 * 1000;
        if (Date.now() - lastFoundBagGlobalAt > maxIdleMs) {
            writeLog("连续 " + storage.get("maxIdleMin", 15) + " 分钟无目标福袋，停止运行");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "超时停止");
            if (storage.get("autoHome", false)) {
                home();
                device.cancelKeepingAwake();
            }
            break;
        }

        if (isOnLiveListPageFast(W, H)) {
            if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
                updateRightSideFloaty("正在直播列表", activeRooms, "搜寻新房(" + activeRooms.length + "/" + targetMaxN + ")");
                let enteredHint = enterUnexploredRoomFromList(activeRooms, W, H);
                if (enteredHint) {
                    waitRoomReadyPatiently(enteredHint, activeRooms, W, H, enterWaitSec);
                } else {
                    sleepWithPauseCheck(1500);
                }
            } else if (activeRooms.length > 0) {
                let bestPick = pickBestRoomByCountdown(activeRooms, -1);
                let targetIdx = bestPick.idx !== -1 ? bestPick.idx : 0;
                updateRightSideFloaty("正在直播列表", activeRooms, "列表进:" + activeRooms[targetIdx].name);
                if (switchByCloseToLiveList(activeRooms[targetIdx], activeRooms, W, H)) {
                    curIdx = targetIdx;
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyPatiently(activeRooms[curIdx].name, activeRooms, W, H, enterWaitSec);
                } else {
                    sleepWithPauseCheck(1500);
                }
            }
            continue;
        }

        let curRoom = activeRooms[curIdx] || activeRooms[0];

        // 【最高优先级：若当前房已到压哨秒数(如59秒)且尚未报名，0延迟立即点击已记忆的福袋坐标报名！】
        let nowPre = Date.now();
        let remPre = (curRoom && curRoom.currentBagEndAt > nowPre) ? Math.round((curRoom.currentBagEndAt - nowPre) / 1000) : 0;
        if (curRoom && !curRoom.isJoined && !curRoom.isBadPrize && remPre > 0 &&
            (storage.get("joinImmediately", false) || remPre <= curRoom.targetJoinSec)) {
            updateRightSideFloaty(curRoom.name, activeRooms, "⚡" + remPre + "s秒点报名!");
            clickBagAndJoinZeroDelay(W, H, curRoom, null, stayThresholdSec);
            continue;
        }

        // 若距离压哨报名点不足 12 秒（例如 71s -> 59s），进入“0.25秒极速看表静默狙击态”，不做重度OCR！
        if (curRoom && !curRoom.isJoined && !curRoom.isBadPrize && remPre > curRoom.targetJoinSec && remPre <= curRoom.targetJoinSec + 12) {
            updateRightSideFloaty(curRoom.name, activeRooms, "狙击准备:" + remPre + "s(目标" + curRoom.targetJoinSec + "s)");
            sleepWithPauseCheck(250);
            continue;
        }

        // 仅在快开奖或刚开完奖 (remPre <= 5秒) 时才检查居中结果弹窗
        if (remPre <= 5) {
            if (checkAndClearResultPopup(W, H, curRoom) !== "NONE") {
                sleepWithPauseCheck(800);
            }
        }

        let sniff = sniffCurrentRoomFast(W, H, activeRooms);
        if (sniff.isListPage) {
            continue;
        }
        if (sniff.rawCleanTitle) {
            curSniffedTitle = sniff.displayTitle;
        }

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
                        let newRem = activeRooms[curIdx].currentBagEndAt > Date.now()
                            ? Math.round((activeRooms[curIdx].currentBagEndAt - Date.now()) / 1000) : 0;
                        if (activeRooms.length < targetMaxN && !activeRooms[curIdx].isJoined &&
                            (newRem === 0 || newRem > stayThresholdSec + 20) &&
                            !hasUrgentRoomInQueue(activeRooms)) {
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
                    if (curTarget.wrongRoomStrikes >= 2) {
                        curTarget.wrongRoomStrikes = 0;
                        writeLog("非指定房[" + sniff.rawCleanTitle + "]，切换目标房");
                        updateRightSideFloaty(curSniffedTitle, activeRooms, "切往目标房");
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

        curRoom = activeRooms[curIdx] || activeRooms[0];
        if (isShopBoundAsGoodPrize(curRoom, curRoom.name)) {
            curRoom.isConfirmedRod = true;
            curRoom.isVerifiedGoodShop = true;
        }

        if (isFudaiPopupAlreadyOpen(W, H)) {
            writeLog("检测到福袋弹窗已打开，立即处理！");
            lastFoundBagGlobalAt = Date.now();
            inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
            refreshStatUI();
        } else {
            if (isRoomPermanentBadPrize(curRoom, curSniffedTitle)) {
                moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, curIdx, W, H, enterWaitSec);
                continue;
            }

            if (checkIsStreamClosedFast(W, H)) {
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

            let topBag = findTopLeftFudai(W, H, 0);

            if (topBag) {
                lastFoundBagGlobalAt = Date.now();
                curRoom.noBagPolls = 0;
                curRoom.lastCheckedAt = Date.now();

                syncRoomFromTopLeftTag(curRoom, topBag);

                if (curRoom.currentBagEndAt > 0 && Date.now() > curRoom.currentBagEndAt + 5000) {
                    resetRoomBagState(curRoom);
                }

                let remSecNow = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 999;
                let shouldJoinNow = !curRoom.isJoined && !curRoom.isBadPrize &&
                                    (storage.get("joinImmediately", false) || (remSecNow <= curRoom.targetJoinSec && remSecNow > 1));

                // 已绑定的店铺，只要左上角读出了时间(currentBagEndAt > now)且还没到59秒报名点，绝不点开福袋弹窗！
                let needOpenInspect = (!curRoom.isVerifiedGoodShop && !curRoom.isConfirmedRod) ||
                                      (topBag.remainSec === 0 && curRoom.currentBagEndAt <= Date.now()) ||
                                      shouldJoinNow;

                if (needOpenInspect) {
                    updateRightSideFloaty(curSniffedTitle, activeRooms, shouldJoinNow ? "⚡秒点福袋报名" : "点开读时间");
                    clickBagAndJoinZeroDelay(W, H, curRoom, topBag, stayThresholdSec);
                    curRoom.lastCheckedAt = Date.now();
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
        }

        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;
        let switchEnabled = storage.get("switchRoom", true);

        let bestPick = (switchEnabled && activeRooms.length > 1) ? pickBestRoomByCountdown(activeRooms, curIdx) : { idx: -1, reason: "" };
        let hasUncheckedOther = (bestPick.idx !== -1 && bestPick.reason === "UNCHECKED" && remSec > curRoom.targetJoinSec + 20 && !curRoom.isJoined);

        if (!hasUncheckedOther && curRoom.isLive && !curRoom.isBadPrize && remSec > 0 &&
            (curRoom.isJoined || remSec <= Math.max(stayThresholdSec, curRoom.targetJoinSec) + 18)) {
            humanBurstLike(curRoom);
            let modeStr = curRoom.isJoined ? ("已参与等开奖:" + remSec + "s") : ("守候秒报:" + remSec + "s");
            updateRightSideFloaty(curSniffedTitle, activeRooms, modeStr);
            sleepWithPauseCheck(700);
            continue;
        }

        if (isDynamicMode && (curRoom.isBadPrize || curRoom.noBagPolls >= 3)) {
            addTempBlacklist(curRoom.name, 15);
            activeRooms.splice(curIdx, 1);
            curIdx = 0;
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

        let stuckNoBag = (curRoom.noBagPolls >= 3);
        let cooldownOk = (now - lastSwitchAt >= SWITCH_COOLDOWN_MS);

        let shouldSwitchNow = false;
        if (bestPick.idx !== -1) {
            if (bestPick.reason === "UNCHECKED" && (remSec > curRoom.targetJoinSec + 20 || remSec === 0 || stuckNoBag || curRoom.isBadPrize)) {
                shouldSwitchNow = true;
            } else if (bestPick.reason === "SOONER") {
                shouldSwitchNow = true;
            } else if (curRoom.isBadPrize || stuckNoBag) {
                shouldSwitchNow = true;
            } else if (bestPick.reason === "REPROBE" && (remSec > curRoom.targetJoinSec + 25 || remSec === 0) && cooldownOk) {
                shouldSwitchNow = true;
            }
        }

        if (shouldSwitchNow) {
            if (stuckNoBag) curRoom.noBagPolls = 0;
            let nextRoom = activeRooms[bestPick.idx];
            writeLog("极速切换[" + bestPick.reason + "] -> " + nextRoom.name);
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
            updateRightSideFloaty(curSniffedTitle, activeRooms, "刷新卡福袋图标");
            refreshStuckBagInRoom(curRoom, activeRooms, W, H, enterWaitSec);
            continue;
        }

        humanBurstLike(curRoom);

        let pMinMs = storage.get("pollMinSec", 1) * 1000;
        let pMaxMs = storage.get("pollMaxSec", 1) * 1000;
        let pollMs = random(pMinMs, pMaxMs);
        let stText = remSec > 0 ? ("实时监控(" + remSec + "s)") : "等待新福袋";
        updateRightSideFloaty(curSniffedTitle, activeRooms, stText);
        sleepWithPauseCheck(pollMs);
    }
}

// ==================== 8. 【基于 03:16 福袋放大图定制的零阻塞识别引擎】 ====================

function waitRoomReadyPatiently(hintTitle, activeRooms, W, H, maxWaitSec) {
    let waitTotal = maxWaitSec || storage.get("enterWaitSec", 12);
    let start = Date.now();
    let displayTitle = hintTitle || "识别中..";

    while ((Date.now() - start) < waitTotal * 1000) {
        waitIfPaused();
        if (isOnLiveListPageFast(W, H)) return null;

        if (isFudaiPopupAlreadyOpen(W, H)) {
            return { x: Math.floor(W * 0.10), y: Math.floor(H * 0.14), remainSec: 0, tag: "弹窗已开", alreadyOpen: true };
        }

        let sniff = sniffCurrentRoomFast(W, H, activeRooms);
        if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2) {
            displayTitle = sniff.displayTitle;
            if (isRoomPermanentBadPrize(null, sniff.rawCleanTitle)) {
                return null;
            }
        }

        let elapsed = Math.round((Date.now() - start) / 1000);
        updateRightSideFloaty(displayTitle, activeRooms, "速扫福袋(" + elapsed + "/" + waitTotal + "s)");

        let bag = findTopLeftFudai(W, H, 0);
        if (bag) {
            writeLog("进房 " + elapsed + "s 捕获福袋(" + (bag.tag || "图标") + ")");
            return bag;
        }
        sleepWithPauseCheck(450);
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
    swipe(sx, Math.floor(H * 0.80), ex, Math.floor(H * 0.18), random(320, 440));
    sleepWithPauseCheck(random(2200, 3000));
    swipe(ex, Math.floor(H * 0.18), sx, Math.floor(H * 0.82), random(320, 440));
    sleepWithPauseCheck(random(1000, 1500));

    waitRoomReadyPatiently(curRoom.name, activeRooms, W, H, enterWaitSec);
}

/**
 * 【针对 03:16 放大图定制的倒计时解析器】：
 * 放大图中倒计时左侧紧挨着白色的“福”字右下笔(易被粘连读成 "703:16" 或 "200:59")，
 * 因此当分钟字符串为2位且 > 15 时（如 "70"、"20"、"80"），强制只取个位数字 ("0")，彻底消除“福”字笔画干扰！
 */
function parseFlexibleCountdownSec(txt) {
    if (!txt) return 0;
    let s = String(txt).trim()
        .replace(/[OoDdQ]/g, "0")
        .replace(/[lI|!]/g, "1")
        .replace(/[Zz]/g, "2")
        .replace(/[Ss]/g, "5");

    if (/\d+\s*\/\s*\d+/.test(s) && s.indexOf(":") === -1 && s.indexOf("：") === -1) {
        return 0;
    }

    let m1 = s.match(/(\d{1,2})\s*[:：.;，,]\s*(\d{2})/);
    if (m1) {
        let mmStr = m1[1];
        let ss = parseInt(m1[2]);
        let mm = parseInt(mmStr);
        // 剥离“福”字粘连在第一位产生的假十位数（抖音福袋最长不超过15分钟）
        if (mm > 15 && mmStr.length === 2) {
            mm = parseInt(mmStr.slice(1));
        }
        if (mm <= 15 && ss < 60 && (mm * 60 + ss >= 2)) {
            return mm * 60 + ss;
        }
    }

    let m2 = s.match(/(?:^|\D)(0\d|1[0-5])([0-5]\d)(?:\D|$)/);
    if (m2) {
        let mm = parseInt(m2[1]);
        let ss = parseInt(m2[2]);
        let total = mm * 60 + ss;
        if (total >= 3 && total <= 900) return total;
    }
    return 0;
}

/**
 * 【基于 03:16 福袋放大图定制的多模板特征定位】：
 * 放大图色彩特征：
 * 1. 左上袋口结：蓝紫色 (#A4A2F8 / #B89AF8)
 * 2. 袋身左右两侧：高饱和粉紫色 (#E85CC8 / #F462C2 / #FA5CB6，蓝通道 B 明显高于绿通道 G)
 * 3. 袋身中部：纯白色蝴蝶结与“福”字 (#FFFFFF / #FFF0FA)
 * 4. 袋底胶囊：深暗紫黑色半透明底框 (#42202C) + 纯白数字 (#FFFFFF)
 */
function findFudaiIconByColor(W, H, minStartX, couponZones) {
    if (!storage.get("colorIconDetect", true)) return null;
    try {
        let screen = captureScreen();
        if (!screen) return null;

        let startX = Math.max(Math.floor(W * 0.02), minStartX || 0);
        let regY = Math.floor(H * 0.115);
        let regW = Math.floor(W * 0.52) - startX;
        let regH = Math.floor(H * 0.058);
        if (regW <= 20) return null;

        let colorTemplates = [
            // 模板A：放大图实测标准粉紫袋身 + 顶部蓝紫袋口 + 中部白色蝴蝶结
            {
                first: "#EE60C2",
                offsets: [[6, 3, "#F664BC"], [-4, -8, "#B49CF8"], [2, -3, "#FFEFF8"]],
                th: 38
            },
            // 模板B：通用超级福袋粉紫色袋身簇
            {
                first: "#F264C3",
                offsets: [[6, 4, "#EB58B8"], [-5, 6, "#F778CE"], [0, -6, "#FF9CE0"]],
                th: 38
            },
            // 模板C：叠加在白色背景大字上的高亮浅粉紫色袋身簇
            {
                first: "#F788D8",
                offsets: [[5, 4, "#EE6AC8"], [-4, 5, "#FCA2E4"], [0, -5, "#FFB8EC"]],
                th: 38
            }
        ];

        for (let tIdx = 0; tIdx < colorTemplates.length; tIdx++) {
            let tpl = colorTemplates[tIdx];
            let pt = images.findMultiColors(
                screen,
                tpl.first,
                tpl.offsets,
                {
                    region: [startX, regY, regW, regH],
                    threshold: tpl.th
                }
            );

            if (pt) {
                let inCoupon = false;
                if (couponZones && couponZones.length > 0) {
                    for (let i = 0; i < couponZones.length; i++) {
                        if (pt.x >= couponZones[i].left && pt.x <= couponZones[i].right) {
                            inCoupon = true;
                            break;
                        }
                    }
                }
                if (!inCoupon) {
                    return { x: pt.x, y: pt.y + 5, remainSec: 0, tag: "粉紫图标" };
                }
            }
        }
    } catch (e) {}
    return null;
}

/**
 * 零无障碍阻塞的左上角福袋极速识别引擎（覆盖第1、2、3、4全部槽位）
 */
function findTopLeftFudai(W, H, minAllowedX) {
    let minX = minAllowedX || 0;

    // 1. 第一重：针对底部深色胶囊倒计时窄带 (Y: 13.8% ~ 18.0% H) 进行 2.4 倍放大微距扫描
    let pillTop = Math.floor(H * 0.138);
    let pillHeight = Math.floor(H * 0.044);
    let slots = [
        { left: Math.max(minX, Math.floor(W * 0.01)), width: Math.floor(W * 0.27) },
        { left: Math.max(minX, Math.floor(W * 0.25)), width: Math.floor(W * 0.29) }
    ];

    let couponForbiddenZones = [];
    let statusFallback = null;

    for (let sIdx = 0; sIdx < slots.length; sIdx++) {
        let sl = slots[sIdx];
        if (sl.width <= 20) continue;

        let res = recognizeRegion(sl.left, pillTop, sl.width, pillHeight, 2.4);
        for (let i = 0; i < res.length; i++) {
            let item = res[i];
            let t = item.text;
            let absX = item.bounds.centerX() + sl.left;
            if (absX < minX) continue;

            if ((t === "券" || t === "领券" || t === "消费券") && absX < W * 0.30) {
                couponForbiddenZones.push({ left: absX - Math.floor(W * 0.038), right: absX + Math.floor(W * 0.038) });
                continue;
            }

            let sec = parseFlexibleCountdownSec(t);
            if (sec > 1) {
                return {
                    x: absX,
                    y: pillTop - Math.floor(H * 0.012),
                    remainSec: sec,
                    tag: t
                };
            }
            if (t.indexOf("待参") !== -1 || t.indexOf("已参") !== -1 || t.indexOf("参与") !== -1 || t.indexOf("福袋") !== -1) {
                statusFallback = {
                    x: absX,
                    y: pillTop - Math.floor(H * 0.012),
                    remainSec: 0,
                    tag: t
                };
            }
        }
    }

    if (statusFallback) return statusFallback;

    // 2. 第二重：多模板粉紫福袋图标颜色识别兜底（基于 03:16 放大图色彩定制）
    return findFudaiIconByColor(W, H, minX, couponForbiddenZones);
}

// ==================== 9. 列表页【无障碍节点 + 移出浮窗双列OCR】双重精准找房 ====================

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
        let primaryTitle = g.lines[0];
        for (let k = 0; k < g.lines.length; k++) {
            let lineTxt = g.lines[k];
            if (lineTxt.indexOf("旗舰") !== -1 || lineTxt.indexOf("专卖") !== -1 || lineTxt.indexOf("专营") !== -1 || lineTxt.indexOf("官方") !== -1) {
                primaryTitle = lineTxt;
                break;
            }
        }
        cards.push({
            shopTitle: cleanAndNormalizeShopName(primaryTitle) || primaryTitle,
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

    let allCards = leftCards.concat(rightCards);
    allCards.sort((a, b) => a.clickY - b.clickY);
    return allCards;
}

function switchByCloseToLiveList(targetRoom, activeRooms, W, H) {
    if (!safeExitRoomToLiveList(W, H)) {
        return false;
    }

    let hasRewoundToTop = false;
    let brand2 = targetRoom.name.slice(0, 2);

    for (let step = 0; step < 8; step++) {
        waitIfPaused();

        // 在静态的“正在直播”列表页使用节点查找极快且不受悬浮窗影响
        let nodeList = textContains(brand2).boundsInside(0, Math.floor(H * 0.12), W, Math.floor(H * 0.96)).find();
        for (let nIdx = 0; nIdx < nodeList.length; nIdx++) {
            let nd = nodeList[nIdx];
            let ndTxt = (nd.text() || "") + " " + (nd.desc() || "");
            if (isStrictRoomMatch(ndTxt, targetRoom)) {
                let b = nd.bounds();
                let clickX = (b.centerX() < W * 0.5) ? Math.floor(W * 0.25) : Math.floor(W * 0.75);
                let clickY = Math.max(Math.floor(H * 0.18), b.centerY() - 50);
                writeLog("列表节点秒中[" + targetRoom.name + "]，点击进入");
                safeClick(clickX, clickY, 10, true);
                sleepWithPauseCheck(random(700, 1000));
                if (!isOnLiveListPageFast(W, H)) {
                    targetRoom.failEnterCount = 0;
                    targetRoom.wrongRoomStrikes = 0;
                    targetRoom.isLive = true;
                    return true;
                }
            }
        }

        let cards = scanTwoColumnLiveList(W, H);
        for (let i = 0; i < cards.length; i++) {
            let card = cards[i];
            if (isStrictRoomMatch(card.fullCardText, targetRoom) || isStrictRoomMatch(card.shopTitle, targetRoom)) {
                writeLog("列表OCR匹配[" + targetRoom.name + "]，点击进入");
                safeClick(card.clickX, card.clickY, 10, true);
                sleepWithPauseCheck(random(700, 1000));

                if (!isOnLiveListPageFast(W, H)) {
                    targetRoom.failEnterCount = 0;
                    targetRoom.wrongRoomStrikes = 0;
                    targetRoom.isLive = true;
                    return true;
                }
            }
        }

        if (isLiveListAtBottomFast(W, H)) {
            if (!hasRewoundToTop) {
                hasRewoundToTop = true;
                scrollLiveListToTopGentle(W, H);
                continue;
            } else {
                writeLog("已从顶到底扫描，暂未见: " + targetRoom.name);
                break;
            }
        }

        writeLog("当前屏未见[" + targetRoom.name + "]，慢滑下一排...");
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        sleepWithPauseCheck(random(900, 1200));
    }

    targetRoom.failEnterCount = (targetRoom.failEnterCount || 0) + 1;
    targetRoom.lastCheckedAt = Date.now();
    return false;
}

function switchBySwipeUpDown(targetRoom, activeRooms, W, H) {
    let maxSwipes = storage.get("maxSwipeCount", 8);
    for (let step = 1; step <= maxSwipes; step++) {
        waitIfPaused();
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.80), ex, Math.floor(H * 0.18), random(320, 440));
        sleepWithPauseCheck(random(700, 1000));

        let sniff = sniffCurrentRoomFast(W, H, activeRooms);
        if (sniff.matchedIdx !== -1 && activeRooms[sniff.matchedIdx].name === targetRoom.name) {
            targetRoom.failEnterCount = 0;
            return true;
        }
    }
    for (let step = 1; step <= maxSwipes; step++) {
        waitIfPaused();
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.18), ex, Math.floor(H * 0.82), random(320, 440));
        sleepWithPauseCheck(random(700, 1000));

        let sniff = sniffCurrentRoomFast(W, H, activeRooms);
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

// ==================== 10. 零阻塞强制点击“一键发表评论” + 结果窗秒关 ====================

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
    let whiteArr = storage.get("prizeWhiteWords", "钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿,钓杆,鱼杆,综合杆,单杆,综合").split(/[,，]/).map(s => s.trim()).filter(s => s);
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

/**
 * 零阻塞强制点击“一键发表评论”（移除 findOne 阻塞，直接用已识别的 OCR 坐标或底部粉红大按钮中心坐标 50%W, 90.5%H 秒点！）
 */
function executeJoinInsidePopup(W, H, popTop, res, curRoom, remainSec, allowFanClub) {
    if (allowFanClub) {
        for (let i = 0; i < res.length; i++) {
            let t = res[i].text;
            let absY = res[i].bounds.centerY() + popTop;
            if (absY >= H * 0.78 && (t.indexOf("加入粉丝团") !== -1 || t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("去加入") !== -1)) {
                writeLog("自动点击[" + t + "]...");
                safeClick(res[i].bounds.centerX(), absY, 10, true);
                handlePossibleSecondaryPrompt(W, H, true);
                sleepWithPauseCheck(900);
                res = recognizeRegion(0, popTop, W, Math.floor(H * 0.53));
                break;
            }
        }
    }

    let clickedBtn = false;

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("一键发表") !== -1 || txt.indexOf("发表评论") !== -1 || txt.indexOf("一键发") !== -1 ||
            txt.indexOf("参与福袋") !== -1 || txt.indexOf("立即参与") !== -1) {
            let btnX = res[i].bounds.centerX();
            let btnY = res[i].bounds.centerY() + popTop;
            writeLog("⚡ 秒点[一键发表评论](" + remainSec + "s): " + txt);
            safeClick(btnX, btnY, 10, true);
            clickedBtn = true;
            break;
        }
    }

    if (!clickedBtn) {
        writeLog("⚡ 强制点击底部粉红大按钮(50%W, 90.5%H)[一键发表评论]！");
        safeClick(Math.floor(W * 0.50), Math.floor(H * 0.905), 12, true);
        clickedBtn = true;
    }

    handlePossibleSecondaryPrompt(W, H, allowFanClub);

    sleepWithPauseCheck(750);
    curRoom.isJoined = true;
    markRoomAsGoodPrizeBound(curRoom, curRoom.name);
    storage.put("joinCount", storage.get("joinCount", 0) + 1);
    writeLog("✅ [" + curRoom.name + "] 已完成报名并绑定店铺！统计+1");

    if (isFudaiPopupAlreadyOpen(W, H)) {
        closeBottomPopupSafely(W, H);
    }
}

function inspectAndJoinInsidePopup(W, H, curRoom) {
    let stayThresholdSec = storage.get("stayThresholdSec", 65);
    return inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
}

function handlePossibleSecondaryPrompt(W, H, allowFanClub) {
    let subRes = recognizeRegion(0, Math.floor(H * 0.45), W, Math.floor(H * 0.50));
    for (let i = 0; i < subRes.length; i++) {
        let t = subRes[i].text;
        if (t.indexOf("同意并加入") !== -1 || t.indexOf("加入会员") !== -1 || t === "发送" ||
            (allowFanClub && (t.indexOf("加入粉丝团") !== -1 || t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("确认加入") !== -1))) {
            let bx = subRes[i].bounds.centerX();
            let by = subRes[i].bounds.centerY() + Math.floor(H * 0.45);
            safeClick(bx, by, 8, true);
            break;
        }
    }
}

function probeNewRoomForTargetPrize(W, H, sniffInfo, activeRooms, enterWaitSec) {
    let rawTitle = sniffInfo.rawCleanTitle || "";
    if (!rawTitle || rawTitle.length < 2) {
        sleepWithPauseCheck(400);
        let retrySniff = sniffCurrentRoomFast(W, H, activeRooms);
        rawTitle = retrySniff.rawCleanTitle || "";
    }

    if (rawTitle.length >= 2) {
        let existIdx = findExistingRoomIndex(rawTitle, activeRooms);
        if (existIdx !== -1) {
            return { addedIdx: existIdx };
        }
        if (isInTempBlacklist(rawTitle) || isRoomPermanentBadPrize(null, rawTitle)) {
            return { addedIdx: -1 };
        }
    }

    let topBag = findTopLeftFudai(W, H, 0);
    if (!topBag) {
        topBag = waitRoomReadyPatiently(rawTitle || "识别店名中..", activeRooms, W, H, enterWaitSec);
    }

    if (!rawTitle || rawTitle.length < 2) {
        let s2 = sniffCurrentRoomFast(W, H, activeRooms);
        rawTitle = s2.rawCleanTitle || "";
    }

    if (!topBag) {
        addTempBlacklist(rawTitle, 12);
        return { addedIdx: -1 };
    }

    // 如果该店铺之前已经绑定为目标鱼竿店铺且左上角已经读出了时间 (>0)，无需再开窗验货！
    if (isShopBoundAsGoodPrize(null, rawTitle) && topBag.remainSec > 3) {
        let roomName = cleanAndNormalizeShopName(rawTitle) || ("目标店" + (activeRooms.length + 1));
        let distinctPrefix = extractDistinctShopKey(roomName) || roomName.slice(0, 4);
        let newRoom = createRoomEntry(activeRooms.length, roomName, distinctPrefix + "*");
        newRoom.currentBagEndAt = Date.now() + topBag.remainSec * 1000;
        newRoom.lastBagX = topBag.x;
        newRoom.lastBagY = topBag.y;
        newRoom.isConfirmedRod = true;
        newRoom.isVerifiedGoodShop = true;
        newRoom.lastCheckedAt = Date.now();
        activeRooms.push(newRoom);
        writeLog("🎯 已绑定鱼竿店直入队列: " + roomName + "(" + topBag.remainSec + "s)");
        return { addedIdx: activeRooms.length - 1 };
    }

    if (!topBag.alreadyOpen) {
        safeClick(topBag.x, topBag.y, 5, true);
        sleepWithPauseCheck(450);
    }

    let popTop = Math.floor(H * 0.45);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.53));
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
        if (absY >= H * 0.52 && absY <= H * 0.78) {
            prizeAreaText += txt + " ";
        }
        let m = txt.match(/(\d{1,2})\s*[:：.]\s*(\d{2})/);
        if (m) parsedSec = parseInt(m[1]) * 60 + parseInt(m[2]);
    }

    if (fullPopupText.indexOf("福袋") === -1 && fullPopupText.indexOf("后开奖") === -1 && fullPopupText.indexOf("发表评论") === -1) {
        closeBottomPopupSafely(W, H);
        let rightBag = findTopLeftFudai(W, H, topBag.x + Math.floor(W * 0.06));
        if (!rightBag) return { addedIdx: -1 };
        safeClick(rightBag.x, rightBag.y, 5, true);
        sleepWithPauseCheck(450);
        res = recognizeRegion(0, popTop, W, Math.floor(H * 0.53));
        prizeAreaText = "";
        fullPopupText = "";
        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text;
            let absY = res[i].bounds.centerY() + popTop;
            fullPopupText += txt + " ";
            if (absY >= H * 0.52 && absY <= H * 0.78) prizeAreaText += txt + " ";
            let m = txt.match(/(\d{1,2})\s*[:：.]\s*(\d{2})/);
            if (m) parsedSec = parseInt(m[1]) * 60 + parseInt(m[2]);
        }
    }

    if (!storage.get("autoJoinFanClub", false) && isFanClubRequiredAndUnmet(res, fullPopupText)) {
        closeBottomPopupSafely(W, H);
        markRoomAsBadPrize(null, rawTitle);
        return { addedIdx: -1 };
    }

    if (storage.get("onlyTargetPrize", true) && !checkIsTargetPrize(prizeAreaText + " " + fullPopupText)) {
        closeBottomPopupSafely(W, H);
        markRoomAsBadPrize(null, rawTitle);
        return { addedIdx: -1 };
    }

    let roomName = cleanAndNormalizeShopName(rawTitle) || ("目标店" + (activeRooms.length + 1));
    markRoomAsGoodPrizeBound(null, roomName);

    let duplicateIdx = findExistingRoomIndex(roomName, activeRooms);
    if (duplicateIdx !== -1) {
        let existRoom = activeRooms[duplicateIdx];
        if (parsedSec > 0) existRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
        existRoom.lastBagX = topBag.x;
        existRoom.lastBagY = topBag.y;
        existRoom.isConfirmedRod = true;
        existRoom.isVerifiedGoodShop = true;
        existRoom.lastCheckedAt = Date.now();
        inspectAndJoinInsidePopup(W, H, existRoom);
        return { addedIdx: duplicateIdx };
    }

    let distinctPrefix = extractDistinctShopKey(roomName) || roomName.slice(0, 4);
    let newRoom = createRoomEntry(activeRooms.length, roomName, distinctPrefix + "*");
    if (parsedSec > 0) newRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
    newRoom.lastBagX = topBag.x;
    newRoom.lastBagY = topBag.y;
    newRoom.inspectedBagId = computeBagId(newRoom.name, newRoom.currentBagEndAt);
    newRoom.isConfirmedRod = true;
    newRoom.isVerifiedGoodShop = true;
    newRoom.lastCheckedAt = Date.now();

    activeRooms.push(newRoom);
    writeLog("🎯 纳入并绑定第" + activeRooms.length + "间: " + roomName);

    inspectAndJoinInsidePopup(W, H, newRoom);
    return { addedIdx: activeRooms.length - 1 };
}

function enterUnexploredRoomFromList(activeRooms, W, H) {
    if (!safeExitRoomToLiveList(W, H)) {
        return "";
    }

    let hasRewound = false;

    for (let page = 0; page < 7; page++) {
        waitIfPaused();

        let cards = scanTwoColumnLiveList(W, H);
        for (let i = 0; i < cards.length; i++) {
            let card = cards[i];
            let fullTxt = card.fullCardText;
            let titleTxt = card.shopTitle;

            let isShop = (fullTxt.indexOf("店") !== -1 || fullTxt.indexOf("旗舰") !== -1 || fullTxt.indexOf("专卖") !== -1 ||
                          fullTxt.indexOf("钓") !== -1 || fullTxt.indexOf("渔") !== -1 || fullTxt.indexOf("官方") !== -1 ||
                          fullTxt.indexOf("汉鼎") !== -1 || fullTxt.indexOf("沃鼎") !== -1 || fullTxt.indexOf("光威") !== -1 ||
                          fullTxt.indexOf("领路") !== -1 || fullTxt.indexOf("具") !== -1 || fullTxt.indexOf("户外") !== -1);
            if (!isShop) continue;

            if (isInTempBlacklist(fullTxt) || isInTempBlacklist(titleTxt) ||
                isRoomPermanentBadPrize(null, fullTxt) || isRoomPermanentBadPrize(null, titleTxt)) {
                continue;
            }

            if (findExistingRoomIndex(titleTxt, activeRooms) !== -1 || findExistingRoomIndex(fullTxt, activeRooms) !== -1) {
                continue;
            }

            let cleanHint = cleanAndNormalizeShopName(titleTxt) || titleTxt.slice(0, 8);
            safeClick(card.clickX, card.clickY, 10, true);
            sleepWithPauseCheck(random(600, 900));
            return cleanHint;
        }

        if (isLiveListAtBottomFast(W, H)) {
            if (!hasRewound) {
                hasRewound = true;
                scrollLiveListToTopGentle(W, H);
                continue;
            }
            break;
        }

        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        sleepWithPauseCheck(1000);
    }
    return "";
}

function hasUrgentRoomInQueue(activeRooms) {
    let now = Date.now();
    for (let i = 0; i < activeRooms.length; i++) {
        let r = activeRooms[i];
        if (!r.isLive || isRoomPermanentBadPrize(r)) continue;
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
        swipe(sx, Math.floor(H * 0.80), ex, Math.floor(H * 0.18), random(300, 420));
        sleepWithPauseCheck(random(650, 950));
        waitRoomReadyPatiently("", activeRooms, W, H, enterWaitSec);
    } else {
        let enteredHint = enterUnexploredRoomFromList(activeRooms, W, H);
        if (enteredHint) {
            waitRoomReadyPatiently(enteredHint, activeRooms, W, H, enterWaitSec);
        }
    }
}

/**
 * 重置单轮福袋到期状态：
 * 【重要】：保留已绑定的目标鱼竿店铺状态 (isVerifiedGoodShop) 与已记住的福袋坐标 (lastBagX, lastBagY)！
 */
function resetRoomBagState(room) {
    if (!room) return;
    room.currentBagEndAt = 0;
    room.inspectedBagId = "";
    room.isJoined = false;
    room.targetJoinSec = generateRandomJoinSec();
    room.isConfirmedRod = isShopBoundAsGoodPrize(room, room.name);
    isRoomPermanentBadPrize(room);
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
        if (!r.isLive || isRoomPermanentBadPrize(r)) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            if (rem > 12 && rem <= 90 && rem < curRem - 12) {
                return { idx: i, reason: "SOONER" };
            }
        }
    }

    for (let i = 1; i <= activeRooms.length; i++) {
        let idx = (Math.max(0, curIdx) + i) % activeRooms.length;
        if (idx === curIdx) continue;
        let r = activeRooms[idx];
        if (!r.isLive || isRoomPermanentBadPrize(r)) continue;
        if (r.lastCheckedAt === 0 && r.currentBagEndAt <= now) {
            return { idx: idx, reason: "UNCHECKED" };
        }
    }

    let soonestIdx = -1;
    let soonestRem = (curIdx >= 0 && curIdx < activeRooms.length && isRoomPermanentBadPrize(activeRooms[curIdx])) ? 9999 : (curRem - 15);

    for (let i = 0; i < activeRooms.length; i++) {
        if (i === curIdx) continue;
        let r = activeRooms[i];
        if (!r.isLive || isRoomPermanentBadPrize(r)) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            if (rem > 12 && rem < soonestRem) {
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
        if (!r.isLive || isRoomPermanentBadPrize(r)) continue;
        if (r.currentBagEndAt <= now && (now - r.lastCheckedAt > 40000)) {
            return { idx: idx, reason: "REPROBE" };
        }
    }

    return { idx: -1, reason: "" };
}

function findBottomCircleXButtonY(W, H) {
    try {
        let screen = captureScreen();
        if (!screen) return Math.floor(H * 0.723);
        let cx = Math.floor(W * 0.50);
        let minY = Math.floor(H * 0.65);
        let maxY = Math.floor(H * 0.79);

        for (let y = minY; y <= maxY; y += 3) {
            let cCenter = screen.pixel(cx, y);
            if (colors.red(cCenter) > 225 && colors.green(cCenter) > 225 && colors.blue(cCenter) > 225) {
                let cTop = screen.pixel(cx, y - 14);
                let cBot = screen.pixel(cx, y + 14);
                if (colors.red(cTop) < 150 && colors.red(cBot) < 150) {
                    return y;
                }
            }
        }
    } catch (e) {}
    return Math.floor(H * 0.723);
}

/**
 * 零无障碍阻塞的开奖结果弹窗秒关函数（移除 findOne 阻塞，仅在倒计时 <=5 秒时调用）
 */
function checkAndClearResultPopup(W, H, curRoom) {
    let offsetY = Math.floor(H * 0.23);
    let res = recognizeRegion(Math.floor(W * 0.10), offsetY, Math.floor(W * 0.80), Math.floor(H * 0.52));
    if (!res || res.length === 0) return "NONE";

    let fullText = res.map(r => r.text).join(" ");

    let isWin = (fullText.indexOf("立即领取") !== -1 || fullText.indexOf("填写地址") !== -1 || fullText.indexOf("收货地址") !== -1) ||
                (fullText.indexOf("恭喜") !== -1 && fullText.indexOf("未中奖") === -1 && fullText.indexOf("中奖") !== -1 && fullText.indexOf("券") === -1);
    if (isWin) {
        if (curRoom) {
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
        }
        return "WIN";
    }

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        if (txt.indexOf("我知道了") !== -1 || txt.indexOf("知道了") !== -1) {
            writeLog("⚡ 秒点[我知道了]关闭结果窗");
            safeClick(res[i].bounds.centerX() + Math.floor(W * 0.10), res[i].bounds.centerY() + offsetY, 8, true);
            if (curRoom) resetRoomBagState(curRoom);
            return "CLOSED_RESULT";
        }
    }

    if (fullText.indexOf("未中奖") !== -1 || fullText.indexOf("好运在路上") !== -1 ||
        fullText.indexOf("祝你一句") !== -1 || fullText.indexOf("万事胜意") !== -1 || fullText.indexOf("等1人抽中") !== -1) {
        writeLog("⚡ 识别到未中奖卡片，秒点[我知道了]与底部 X");
        safeClick(Math.floor(W * 0.50), Math.floor(H * 0.578), 8, true);
        if (curRoom) resetRoomBagState(curRoom);
        return "CLOSED_RESULT";
    }

    let isCouponCenterPopup = (/满\s*\d+\s*减/.test(fullText) || fullText.indexOf("立即使用") !== -1 ||
                               fullText.indexOf("开心收下") !== -1 || fullText.indexOf("去使用") !== -1 ||
                               fullText.indexOf("翻卡最高") !== -1) && fullText.indexOf("超级福袋") === -1;
    if (isCouponCenterPopup) {
        let xBtnY = findBottomCircleXButtonY(W, H);
        writeLog("⚡ 识别到满减券弹窗，点击下方圆圈 X (Y:" + xBtnY + ")关闭！");
        safeClick(Math.floor(W * 0.50), xBtnY, 6, true);
        return "CLOSED_RESULT";
    }

    return "NONE";
}