"ui";

/**
 * 抖音鱼竿/通用多直播间福袋助手 v11.0
 *
 * 核心升级：
 * 1. [新增模式C：关注流顺序上下滑动态队列模式 (默认首选)]
 *    - 从关注开播列表第1个直播间进入后启动，按顺序向下滑设定的 X 个房间，到底后向上滑回巡查；
 *    - 进房 0.6s 极速读取左上角店名，福袋一出现 0.5s 内极速点开验证礼品名称与时间；
 *    - 若非目标礼品，在浮窗列表明确标出“(非目标礼品)”并滑走；
 *    - 若是目标礼品且时间 <= 60秒(可设)，留在原地报名等开奖；若 > 60秒，记录时间继续滑下一个；
 *    - 动态关播对齐：从3向上滑若2号房已关闭，或向下滑若5号房已关闭，自动剔除已关播房间，后续房间序号与名字自动向上递增对齐！
 * 2. [彻底解决模式B切换慢、读名慢、读福袋慢与误退桌面问题]
 *    - 直播间内全面废除会阻塞数秒的无障碍 findOne() 遍历，改为毫秒级局部图像裁剪OCR + 多点颜色识别；
 *    - 移除退房时的 back() 补按与找房失败时的 home() 触发，杜绝直播窗口意外退回桌面。
 * 3. [右侧紧凑悬浮窗集成“暂停/继续”与“结束”实体按钮]
 */

let storage = storages.create("fishing_rod_fudai_v110");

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
            <text text="抖音多直播间福袋助手 v11.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

            {/* 一、巡查模式选择：模式C(顺序上下滑动态队列) / 模式B(指定名单) / 模式A(列表搜寻) */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、选择巡查模式" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="patrolModeGroup" orientation="vertical">
                        <radio id="modeSequential" text="模式C(推荐)：关注流顺序上下滑模式 (从第1个直播间进入，上下滑X个房间并动态对齐关播位置)" checked="{{storage.get('patrolMode', 'sequential') === 'sequential'}}" textSize="12sp"/>
                        <radio id="modeFixed" text="模式B：指定名单模式 (按下方勾选的1~6个指定直播间切换)" checked="{{storage.get('patrolMode', 'sequential') === 'fixed'}}" textSize="12sp"/>
                        <radio id="modeDynamic" text="模式A：关注列表自动搜寻模式 (退回列表挑满N个目标房)" checked="{{storage.get('patrolMode', 'sequential') === 'dynamic'}}" textSize="12sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical" bg="#E8F5E9" padding="6 4" marginTop="4">
                        <text text="【模式C/A设置】总共巡查房间数 X：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="dynamicMaxN" inputType="number" text="{{storage.get('dynamicMaxN', '6')}}" w="45dp" textSize="13sp" gravity="center"/>
                        <text text="个 | 停留报名阈值：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="stayThresholdSec" inputType="number" text="{{storage.get('stayThresholdSec', '60')}}" w="45dp" textSize="13sp" gravity="center"/>
                        <text text="秒" textSize="12sp" textColor="#1B5E20"/>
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
                    <text text="二、检测速度、粉丝团、礼品过滤与压哨设置" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    
                    <horizontal gravity="center_vertical">
                        <text text="平时检测间隔：" textSize="12sp" w="95dp"/>
                        <input id="pollMinSec" inputType="number" text="{{storage.get('pollMinSec', '2')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="pollMaxSec" inputType="number" text="{{storage.get('pollMaxSec', '4')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (进房期每0.5s极速扫)" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋：" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec', '12')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (福袋一出来0.5s内立即点开)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="压哨报名区间：" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '45')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '60')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒随机报名" textSize="12sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="autoJoinFanClubToggle" text="允许自动点击“加入粉丝团/购物粉丝团”(可能消耗1抖币)" checked="{{storage.get('autoJoinFanClub', false)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="onlyTargetPrizeToggle" text="开启礼品名称过滤 (不匹配则在列表标出“非目标礼品”)" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp" margin="0 2"/>
                    <horizontal gravity="center_vertical">
                        <text text="礼品必含词：" textSize="12sp" w="85dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', '钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿,钓杆,鱼杆,综合杆,单杆')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除干扰词：" textSize="12sp" w="85dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', '竿包,杆包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>

                    <Switch id="colorIconDetectToggle" text="开启福袋粉紫图标极速找色 (0.5s秒级响应福袋出现)" checked="{{storage.get('colorIconDetect', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="reopenVerifyToggle" text="报名后再次点开福袋确认“任务已完成”(防假报名)" checked="{{storage.get('reopenVerify', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="switchRoomToggle" text="开启跨直播间切换 (单房间卡福袋自动上下滑刷新)" checked="{{storage.get('switchRoom', true)}}" textSize="12sp" margin="0 2"/>

                    <text text="当福袋结束后新福袋卡住不显示时 (刷新方式)：" textSize="12sp" textColor="#0055AA" marginTop="4"/>
                    <radiogroup id="stuckRefreshGroup" orientation="vertical">
                        <radio id="stuckSwipe" text="刷新A：上下滑动到另一直播间再滑回来 (速度快，推荐)" checked="{{storage.get('stuckRefreshMethod', 'swipe') === 'swipe'}}" textSize="12sp"/>
                        <radio id="stuckReenter" text="刷新B：点右上角X关闭后从关注列表重新进入" checked="{{storage.get('stuckRefreshMethod', 'swipe') === 'reenter'}}" textSize="12sp"/>
                    </radiogroup>

                    <text text="【模式B】切换直播间方式：" textSize="12sp" textColor="#444444" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="vertical">
                        <radio id="methodSwipeStream" text="切房1：在直播间内直接上下滑动寻找指定房 (极速不退房)" checked="{{storage.get('switchMethod', 'swipe') === 'swipe'}}" textSize="12sp"/>
                        <radio id="methodCloseList" text="切房2：点右上角X从关注“正在直播”列表进" checked="{{storage.get('switchMethod', 'swipe') === 'list'}}" textSize="12sp"/>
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
                    <Switch id="autoHomeToggle" text="超时无福袋自动退回桌面息屏 (默认关闭防误退)" checked="{{storage.get('autoHome', false)}}" textSize="12sp"/>
                    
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
let tempSkipBlacklist = {};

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

function waitIfPaused() {
    while (isPaused) {
        sleep(300);
    }
}

function sleepWithPauseCheck(ms) {
    let step = 300;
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
    let pMode = "sequential";
    if (ui.modeFixed.isChecked()) pMode = "fixed";
    else if (ui.modeDynamic.isChecked()) pMode = "dynamic";
    storage.put("patrolMode", pMode);

    let dynN = parseInt(ui.dynamicMaxN.text().trim()) || 6;
    storage.put("dynamicMaxN", Math.max(1, Math.min(10, dynN)));

    let staySec = parseInt(ui.stayThresholdSec.text().trim()) || 60;
    storage.put("stayThresholdSec", Math.max(20, Math.min(300, staySec)));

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

    let waitS = parseInt(ui.enterWaitSec.text().trim()) || 12;
    storage.put("enterWaitSec", Math.max(4, Math.min(30, waitS)));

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
    storage.put("switchMethod", ui.methodCloseList.isChecked() ? "list" : "swipe");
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
            toast("启动成功！请切到抖音第1个直播间");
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
                    <text id="fwCurName" text="极速识别中.." textColor="#00FF7F" textSize="10sp" textStyle="bold" maxLines="1" ellipsize="end" marginLeft="2dp" includeFontPadding="false"/>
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
    ui.run(() => {
        try {
            if (floatWindow && floatWindow.fwRoot) {
                floatWindow.fwRoot.setVisibility(visible ? 0 : 4);
                floatWindow.setTouchable(visible);
            }
        } catch (e) {}
    });
    sleep(80);
}

function updateRightSideFloaty(curSniffedTitle, activeRooms, actionStatus) {
    if (!floatWindow) return;
    let now = Date.now();
    let itemTexts = [];

    if (activeRooms.length === 0) {
        itemTexts.push("正在读取第1个直播间...");
    } else {
        for (let i = 0; i < Math.min(10, activeRooms.length); i++) {
            let r = activeRooms[i];
            let fullName = r.name;

            let statusSecondLine = "   待巡查";
            if (!r.isLive) {
                statusSecondLine = "   已下播";
            } else if (r.isBadPrize) {
                if (r.currentBagEndAt > now) {
                    let rem = Math.max(0, Math.round((r.currentBagEndAt - now) / 1000));
                    let mm = Math.floor(rem / 60);
                    let ss = rem % 60;
                    let fmt = (mm < 10 ? "0" + mm : mm) + ":" + (ss < 10 ? "0" + ss : ss);
                    statusSecondLine = "   " + fmt + " (非目标礼品)";
                } else {
                    statusSecondLine = "   非目标礼品";
                }
            } else if (r.currentBagEndAt > now) {
                let rem = Math.max(0, Math.round((r.currentBagEndAt - now) / 1000));
                let mm = Math.floor(rem / 60);
                let ss = rem % 60;
                let fmt = (mm < 10 ? "0" + mm : mm) + ":" + (ss < 10 ? "0" + ss : ss);

                if (r.isJoined) {
                    statusSecondLine = "   " + fmt + " (已报名等开奖)";
                } else {
                    statusSecondLine = "   " + fmt + " (" + r.targetJoinSec + "s报名)";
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

// ==================== 4. 极速 OCR 引擎与穿透式安全点击 ====================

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

function safeClick(x, y, customMaxOffset, fastMode) {
    waitIfPaused();
    let maxOff = customMaxOffset || 10;
    let minOff = Math.min(4, maxOff);
    let ox = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let oy = (random(0, 1) === 0 ? 1 : -1) * random(minOff, maxOff);
    let tx = Math.max(10, Math.min(device.width - 10, Math.floor(x + ox)));
    let ty = Math.max(10, Math.min(device.height - 10, Math.floor(y + oy)));

    let nearFloaty = (tx > device.width * 0.52 && ty > device.height * 0.15 && ty < device.height * 0.58);
    if (nearFloaty && floatWindow) {
        try { floatWindow.setTouchable(false); } catch (e) {}
        sleep(50);
    }

    press(tx, ty, random(45, 85));

    if (nearFloaty && floatWindow) {
        sleep(50);
        try { floatWindow.setTouchable(true); } catch (e) {}
    }

    sleepWithPauseCheck(fastMode ? random(750, 1150) : random(1200, 2200));
}

function closeBottomPopupSafely(W, H) {
    safeClick(Math.floor(W * 0.30), Math.floor(H * 0.24), 10, true);
}

function humanBurstLike() {
    waitIfPaused();
    if (!storage.get("randomLike", true)) return;
    if (Date.now() - lastBurstTimeAt < 10000) return;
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
    sleepWithPauseCheck(random(600, 1200));
}

// ==================== 5. 零无障碍阻塞的极速店名读取与页面判定 ====================

/**
 * 极速判断是否处于“正在直播”列表页（纯局部OCR，耗时仅 60~90ms，彻底废除会卡死数秒的 findOne）
 */
function isOnLiveListPageFast(W, H) {
    let topCenter = recognizeRegion(Math.floor(W * 0.36), Math.floor(H * 0.042), Math.floor(W * 0.28), Math.floor(H * 0.045));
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

/**
 * 极速安全退出当前直播间回到“正在直播”列表页：
 * 1. 彻底移除无障碍阻塞调用，0.1秒内立即点击直播间右上角 X (94.3% W, 6.7% H)；
 * 2. 彻底移除 back() 返回键补按，100% 杜绝因连按返回键导致抖音退回手机桌面！
 */
function safeExitRoomToLiveList(W, H) {
    waitIfPaused();
    if (isOnLiveListPageFast(W, H)) {
        return true;
    }
    // 立即点击直播间右上角 X，零等待
    safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5, true);
    sleepWithPauseCheck(random(900, 1300));
    return isOnLiveListPageFast(W, H);
}

function isStrictRoomMatch(candidateText, roomObj) {
    if (!candidateText || !roomObj) return false;
    let cleanCand = String(candidateText).replace(/\s+/g, "");
    if (cleanCand.length < 2) return false;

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

function extractDistinctShopKey(rawTitle) {
    if (!rawTitle) return "";
    let s = String(rawTitle)
        .replace(/旗舰店|专卖店|专营店|官方店|直播间|正在直播|直播中|关注的店|互关|关注|抖音|卖货/g, "")
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    if (s.length < 2) return "";
    return s.slice(0, 4);
}

/**
 * 判断两个直播间名称是否为同一个直播间（用于模式C动态上下滑对齐与去重）
 */
function isSameShopName(nameA, nameB) {
    if (!nameA || !nameB) return false;
    let cleanA = String(nameA).replace(/\s+|\.\./g, "");
    let cleanB = String(nameB).replace(/\s+|\.\./g, "");
    if (cleanA === cleanB) return true;

    // 汉鼎官方 vs 汉鼎户外 严格区分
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
    let mode = storage.get("patrolMode", "sequential");
    if (mode === "dynamic" || mode === "sequential") return [];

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
 * 【极速读取左上角直播间名称 (<100ms)】：
 * 彻底移除会阻塞数秒的 className("TextView").find() 无障碍查询，
 * 直接裁剪左上角第一行店名框 (X: 13.8%~44.5% W, Y: 4.1%~6.8% H) 进行极速 OCR！
 */
function sniffCurrentRoomFast(W, H, activeRooms) {
    let roiL = Math.floor(W * 0.138);
    let roiT = Math.floor(H * 0.041);
    let roiW = Math.floor(W * 0.310);
    let roiH = Math.floor(H * 0.027);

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
    let cleanName = combinedTitle.replace(/[^a-zA-Z0-9\u4e00-\u9fa5]/g, "");
    cleanName = cleanName.replace(/^[A-Za-z0-9](?=[\u4e00-\u9fa5])/, "").replace(/旗舰店直$/, "旗舰店");

    if (cleanName.length >= 2) {
        let existIdx = findExistingRoomIndex(cleanName, activeRooms);
        if (existIdx !== -1) {
            return { isListPage: false, matchedIdx: existIdx, displayTitle: activeRooms[existIdx].name, rawCleanTitle: cleanName };
        }
    }

    let shortDisplay = cleanName ? (cleanName.length > 9 ? cleanName.slice(0, 9) : cleanName) : "";
    return { isListPage: false, matchedIdx: -1, displayTitle: shortDisplay, rawCleanTitle: cleanName };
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

// ==================== 6. 【全新模式C】：关注流顺序上下滑动态队列引擎 ====================

/**
 * 模式C核心引擎：
 * 1. 用户从关注已开播列表进入第1个直播间后启动；
 * 2. 极速读取左上角直播间名称、极速检测福袋(0.5s一扫)、点开福袋读取礼品名称与倒计时：
 *    - 若不是目标礼品：在列表中标出“(非目标礼品)”，继续滑下一个；
 *    - 若是目标礼品且剩余时间 <= stayThresholdSec (默认60秒)：留在原地报名并等待开奖；
 *    - 若是目标礼品且剩余时间 > stayThresholdSec：记录时间到列表，继续向下滑第2、3...X个直播间；
 * 3. 动态关播位置对齐：
 *    - 从3向上滑回时，若2号房已关播消失（直接滑到了1号房），自动剔除原2号房，3、4、5、6号房自动向上递增为2、3、4、5号房；
 *    - 向下滑时，若中间某号房(如5号房)已关播消失（直接滑到了6号房），自动剔除5号房并将后续房间向上递增对齐！
 */
function runModeCSequentialEngine() {
    let W = device.width;
    let H = device.height;
    let maxRoomsX = storage.get("dynamicMaxN", 6);
    let stayThresholdSec = storage.get("stayThresholdSec", 60);
    let enterWaitSec = storage.get("enterWaitSec", 12);

    let patrolList = []; // 顺序存放房间1..X
    let curPos = 0;      // 当前所在房间在 patrolList 中的索引 (0 表示房间1)
    let dir = 1;         // 滑动方向：1 表示向下滑(手指往上推，去往 2,3..X)，-1 表示向上滑(手指往下拉，回到 ..3,2,1)
    let lastFoundBagGlobalAt = Date.now();

    // 若用户在“正在直播”列表页启动了模式C，自动帮他点进第1个直播间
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

        // 步骤1：极速读取当前画面左上角的真实店名（最多连读2次确保刚滑入时读准）
        let sniff = sniffCurrentRoomFast(W, H, patrolList);
        if (!sniff.rawCleanTitle || sniff.rawCleanTitle.length < 2) {
            sleepWithPauseCheck(400);
            sniff = sniffCurrentRoomFast(W, H, patrolList);
        }
        let actualName = sniff.rawCleanTitle ? sniff.rawCleanTitle.slice(0, 9) : ("直播间" + (curPos + 1));

        // 步骤2：检查当前画面是否显示“直播已结束”，若已结束则从队列中剔除并继续滑动
        if (checkIsStreamClosedFast(W, H)) {
            writeLog("检测到[" + actualName + "]直播已结束，移出列表");
            if (curPos < patrolList.length) {
                patrolList.splice(curPos, 1);
            }
            updateRightSideFloaty("已下播移除", patrolList, "房间下播移出");
            stepSlideAndSyncQueue(W, H, patrolList, curPos, dir, maxRoomsX);
            continue;
        }

        // 步骤3：首次将房间加入 patrolList 或对齐当前 curPos 的房间信息
        if (patrolList.length === 0) {
            let firstRoom = createRoomEntry(0, actualName, extractDistinctShopKey(actualName) + "*");
            patrolList.push(firstRoom);
            curPos = 0;
        } else if (curPos >= patrolList.length) {
            let existIdx = findExistingRoomIndex(actualName, patrolList);
            if (existIdx !== -1) {
                curPos = existIdx;
            } else {
                let nr = createRoomEntry(patrolList.length, actualName, extractDistinctShopKey(actualName) + "*");
                patrolList.push(nr);
                curPos = patrolList.length - 1;
            }
        } else {
            // 同步最新读到的清晰店名
            if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2) {
                patrolList[curPos].name = actualName;
            }
        }

        let curRoom = patrolList[curPos];
        curRoom.lastEnterAt = Date.now();
        updateRightSideFloaty(curRoom.name, patrolList, "位置:" + (curPos + 1) + "/" + maxRoomsX);

        // 步骤4：清理可能存在的开奖结果弹窗（“我知道了”或中奖框）
        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            updateRightSideFloaty(curRoom.name, patrolList, "开奖已清理");
            sleepWithPauseCheck(random(2000, 3200));
        }

        // 步骤5：极速检测左上角福袋（每 0.5 秒扫描一次，福袋一出来立即响应！）
        let topBag = waitBagFastInModeC(curRoom, patrolList, W, H, enterWaitSec);

        if (topBag) {
            lastFoundBagGlobalAt = Date.now();
            curRoom.noBagPolls = 0;
            curRoom.lastCheckedAt = Date.now();

            if (topBag.remainSec > 3) {
                curRoom.currentBagEndAt = Date.now() + topBag.remainSec * 1000;
            }
            if (curRoom.currentBagEndAt > 0 && Date.now() > curRoom.currentBagEndAt + 4000) {
                resetRoomBagState(curRoom);
            }

            let curBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
            let needInspect = (curRoom.inspectedBagId !== curBagId) || (curRoom.currentBagEndAt <= Date.now());
            let remNow = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 999;

            // 点开福袋检查礼品名称是否匹配、读取准确倒计时，若时间 <= stayThresholdSec 则直接报名！
            if (needInspect || (!curRoom.isJoined && !curRoom.isBadPrize && remNow <= stayThresholdSec)) {
                updateRightSideFloaty(curRoom.name, patrolList, "点开查礼品/时间");
                safeClick(topBag.x, topBag.y, 6, true);
                inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
                refreshStatUI();
            }
        } else {
            curRoom.noBagPolls += 1;
            curRoom.lastCheckedAt = Date.now();
            resetRoomBagState(curRoom);
            updateRightSideFloaty(curRoom.name, patrolList, "当前无福袋");
        }

        // 步骤6：判断是【留在原地报名等待开奖】还是【继续滑动到下一个直播间】
        let remSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;

        // 情况A：当前福袋是目标礼品，且时间 <= stayThresholdSec (默认60秒) 或已经报名 -> 留在原地直到开奖结束！
        if (!curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= stayThresholdSec)) {
            writeLog("[" + curRoom.name + "] 剩余 " + remSec + "s (<=阈值" + stayThresholdSec + "s)，留原地等开奖");
            stayAndWaitDrawInModeC(W, H, curRoom, patrolList, stayThresholdSec);
            // 开完奖后继续在当前房看一眼是否秒发新福袋，下一轮循环处理
            continue;
        }

        // 情况B：检查队列中是否有其他已记录的鱼竿房间即将进入 <= stayThresholdSec + 18秒 的紧急开奖窗口
        let urgentIdx = findUrgentRoomInModeC(patrolList, curPos, stayThresholdSec);
        if (urgentIdx !== -1 && urgentIdx !== curPos) {
            let targetDir = urgentIdx > curPos ? 1 : -1;
            writeLog("队列中[" + patrolList[urgentIdx].name + "]快到点，向" + (targetDir === 1 ? "下" : "上") + "滑回守候");
            let syncRes = stepSlideAndSyncQueue(W, H, patrolList, curPos, targetDir, maxRoomsX);
            curPos = syncRes.newPos;
            dir = syncRes.newDir;
            continue;
        }

        // 情况C：时间 > 60秒（或无福袋 / 非目标礼品）-> 按顺序滑向下一个直播间（总共滑 maxRoomsX 个房间）
        if (dir === 1 && curPos >= maxRoomsX - 1) {
            dir = -1; // 已滑满设定的第 X 个房间，调头向上滑回
        } else if (dir === -1 && curPos <= 0) {
            dir = 1;  // 已回到第 1 个房间，调头向下滑
        }

        let stepRes = stepSlideAndSyncQueue(W, H, patrolList, curPos, dir, maxRoomsX);
        curPos = stepRes.newPos;
        dir = stepRes.newDir;
    }
}

/**
 * 模式C极速福袋检测器：
 * 每 0.5 秒扫描一次左上角福袋（粉紫图标找色仅需20ms + 局部OCR 80ms），
 * 如果房间已经有已知倒计时或刚滑入，福袋一出现 0.5 秒内立即捕获！
 */
function waitBagFastInModeC(curRoom, patrolList, W, H, maxWaitSec) {
    // 若该房间之前已经探查过为“非目标礼品”且福袋还没过期，无需再等12秒，扫1次即可滑走
    let now = Date.now();
    if (curRoom.isBadPrize && curRoom.currentBagEndAt > now) {
        return findTopLeftFudai(W, H);
    }

    let waitSec = (curRoom.lastCheckedAt > 0 && curRoom.currentBagEndAt === 0) ? Math.min(6, maxWaitSec) : maxWaitSec;
    let start = Date.now();

    while ((Date.now() - start) < waitSec * 1000) {
        waitIfPaused();
        // 优先用 20ms 极速粉紫图标找色 + 局部 OCR
        let bag = findTopLeftFudai(W, H);
        if (bag) {
            return bag;
        }

        // 若还没有读出清晰店名，顺手刷新一次店名
        if (curRoom.name.indexOf("直播间") === 0) {
            let sf = sniffCurrentRoomFast(W, H, patrolList);
            if (sf.rawCleanTitle && sf.rawCleanTitle.length >= 2) {
                curRoom.name = sf.rawCleanTitle.slice(0, 9);
            }
        }

        let elapsed = ((Date.now() - start) / 1000).toFixed(0);
        updateRightSideFloaty(curRoom.name, patrolList, "速扫福袋(" + elapsed + "/" + waitSec + "s)");
        sleepWithPauseCheck(450);
    }
    return null;
}

/**
 * 【模式C核心：单步滑动并动态同步关播房间队列】
 * 处理用户要求的全部关播跳位场景：
 * - 从 3 向上滑（dir = -1，期望到 curPos - 1 即 2号房）：若 2号房已关播消失，实际会滑到 1号房(patrolList[0])，
 *   脚本自动将 2号房从 patrolList 中剔除，原 3、4、5、6 号房位置全部向上递增为 2、3、4、5 号房！
 * - 从 4 向下滑（dir = 1，期望到 curPos + 1 即 5号房）：若 5号房已关播消失，实际会滑到 6号房(patrolList[5])，
 *   脚本自动将 5号房从 patrolList 中剔除，原 6号房向上递增为 5号房！
 */
function stepSlideAndSyncQueue(W, H, patrolList, curPos, dir, maxRoomsX) {
    waitIfPaused();
    let prevName = (curPos >= 0 && curPos < patrolList.length) ? patrolList[curPos].name : "";

    // 执行单步上下滑动
    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    if (dir === 1) {
        // 向下滑到下一个直播间（手指从下往上推）
        updateRightSideFloaty(prevName, patrolList, "下滑至第" + (curPos + 2) + "间..");
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(300, 420));
    } else {
        // 向上滑回上一个直播间（手指从上往下拉）
        updateRightSideFloaty(prevName, patrolList, "上滑回第" + curPos + "间..");
        swipe(sx, Math.floor(H * 0.22), ex, Math.floor(H * 0.78), random(300, 420));
    }

    // 等待 0.65 秒直播间切换动画完成，立即极速读取新直播间左上角店名
    sleepWithPauseCheck(650);
    let sniff = sniffCurrentRoomFast(W, H, patrolList);
    if (!sniff.rawCleanTitle || sniff.rawCleanTitle.length < 2) {
        sleepWithPauseCheck(450);
        sniff = sniffCurrentRoomFast(W, H, patrolList);
    }
    let actualName = sniff.rawCleanTitle ? sniff.rawCleanTitle.slice(0, 9) : "";

    // 如果滑入的房间恰好显示“直播已结束”，再顺着同方向滑一步跨过去
    if (checkIsStreamClosedFast(W, H)) {
        let closedPos = curPos + dir;
        if (closedPos >= 0 && closedPos < patrolList.length) {
            writeLog("[" + patrolList[closedPos].name + "]已关播，队列向上递增对齐");
            patrolList.splice(closedPos, 1);
        }
        return stepSlideAndSyncQueue(W, H, patrolList, Math.max(0, Math.min(curPos, patrolList.length - 1)), dir, maxRoomsX);
    }

    // 情况1：滑动后店名与滑动前完全一样（说明已经滑到了关注直播流的顶部第1间或最底部最后一间，滑不动了）
    if (actualName && prevName && isSameShopName(actualName, prevName)) {
        if (dir === -1) {
            // 向上滑不动了，说明当前就是最顶部的第 1 号房间！如果 curPos > 0，说明排在当前房间前面的房间已经全部关播消失了！
            if (curPos > 0) {
                writeLog("上方 1~" + curPos + " 号房已关播，当前房递增为 1 号房");
                patrolList.splice(0, curPos);
            }
            return { newPos: 0, newDir: 1 };
        } else {
            // 向下滑不动了，说明已经到底部了！如果 patrolList 后面还有旧记录，说明后面的房间已关播，直接截断并调头向上
            if (curPos + 1 < patrolList.length) {
                writeLog("下方房间已关播到底，清理尾部并调头向上");
                patrolList.splice(curPos + 1);
            }
            return { newPos: curPos, newDir: -1 };
        }
    }

    // 情况2：向上滑（dir === -1，从 curPos 滑向期望的 curPos - 1）
    if (dir === -1) {
        let expectedPos = Math.max(0, curPos - 1);
        if (expectedPos < patrolList.length && actualName) {
            if (isSameShopName(actualName, patrolList[expectedPos].name)) {
                // 正常到达上一间
                return { newPos: expectedPos, newDir: (expectedPos === 0 ? 1 : -1) };
            }
            // 检查是否因为中间房间(如2号房)已关播，直接滑到了更上面的房间(如1号房 k < expectedPos)
            let matchedUpperIdx = -1;
            for (let k = expectedPos - 1; k >= 0; k--) {
                if (isSameShopName(actualName, patrolList[k].name)) {
                    matchedUpperIdx = k;
                    break;
                }
            }
            if (matchedUpperIdx !== -1) {
                let removedCount = curPos - matchedUpperIdx - 1;
                writeLog("检测到中间 " + removedCount + " 个房间已关闭，列表位置自动向上递增对齐！");
                patrolList.splice(matchedUpperIdx + 1, removedCount);
                return { newPos: matchedUpperIdx, newDir: (matchedUpperIdx === 0 ? 1 : -1) };
            } else {
                // 滑到了一个之前未记录或改名的房间，直接更新 expectedPos 的名字与状态
                patrolList[expectedPos].name = actualName;
                patrolList[expectedPos].matchKey = extractDistinctShopKey(actualName) + "*";
                resetRoomBagState(patrolList[expectedPos]);
                return { newPos: expectedPos, newDir: (expectedPos === 0 ? 1 : -1) };
            }
        }
        return { newPos: expectedPos, newDir: (expectedPos === 0 ? 1 : -1) };
    }

    // 情况3：向下滑（dir === 1，从 curPos 滑向期望的 curPos + 1）
    let nextPos = curPos + 1;
    if (nextPos < patrolList.length && actualName) {
        if (isSameShopName(actualName, patrolList[nextPos].name)) {
            // 正常到达下一间
            let nextDir = (nextPos >= maxRoomsX - 1) ? -1 : 1;
            return { newPos: nextPos, newDir: nextDir };
        }
        // 检查是否因为 5号房(nextPos)已关闭，直接滑到了后面的 6号房(m > nextPos)
        let matchedLowerIdx = -1;
        for (let m = nextPos + 1; m < patrolList.length; m++) {
            if (isSameShopName(actualName, patrolList[m].name)) {
                matchedLowerIdx = m;
                break;
            }
        }
        if (matchedLowerIdx !== -1) {
            let removedCount = matchedLowerIdx - nextPos;
            writeLog("检测到第 " + (nextPos + 1) + " 号房已关闭，后续房间向上递增对齐！");
            patrolList.splice(nextPos, removedCount);
            let nextDir = (nextPos >= maxRoomsX - 1) ? -1 : 1;
            return { newPos: nextPos, newDir: nextDir };
        } else {
            // 原 nextPos 房间已关闭且滑入了替补的新直播间，更新该位置的名字并重置福袋状态
            writeLog("第 " + (nextPos + 1) + " 号房已替换为新房间[" + actualName + "]");
            patrolList[nextPos] = createRoomEntry(nextPos, actualName, extractDistinctShopKey(actualName) + "*");
            let nextDir = (nextPos >= maxRoomsX - 1) ? -1 : 1;
            return { newPos: nextPos, newDir: nextDir };
        }
    } else {
        // 首次向下拓新进入第 nextPos 号房间
        let roomTitle = actualName || ("直播间" + (nextPos + 1));
        let newEntry = createRoomEntry(nextPos, roomTitle, extractDistinctShopKey(roomTitle) + "*");
        patrolList.push(newEntry);
        let newIdx = patrolList.length - 1;
        let nextDir = (newIdx >= maxRoomsX - 1) ? -1 : 1;
        return { newPos: newIdx, newDir: nextDir };
    }
}

/**
 * 模式C弹窗内礼品检查与报名：
 * 若时间 <= stayThresholdSec，当场或等至压哨秒数报名；若 > stayThresholdSec，仅记录时间与礼品状态并关窗滑走
 */
function inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec) {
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

    // 检查礼品名称是否匹配必含词
    if (storage.get("onlyTargetPrize", true) && (fullPopupText.indexOf("福袋") !== -1 || fullPopupText.indexOf("参考价值") !== -1 || fullPopupText.indexOf("免费购") !== -1)) {
        if (!checkIsTargetPrize(prizeAreaText)) {
            curRoom.isBadPrize = true;
            writeLog("[" + curRoom.name + "] 非目标礼品(" + prizeAreaText.trim().slice(0, 8) + ")，已在列表标出");
            closeBottomPopupSafely(W, H);
            return;
        } else {
            curRoom.isBadPrize = false;
        }
    }

    let allowFanClub = storage.get("autoJoinFanClub", false);
    if (!allowFanClub && isFanClubRequiredAndUnmet(res, fullPopupText)) {
        curRoom.isBadPrize = true;
        writeLog("需加入粉丝团(开关未开)，标为跳过");
        closeBottomPopupSafely(W, H);
        return;
    }

    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;

    // 若剩余时间 > stayThresholdSec (如 > 60秒)，先收起弹窗滑去下一个房间！
    if (remainSec > stayThresholdSec) {
        writeLog("[" + curRoom.name + "] 礼品匹配，剩余 " + remainSec + "s (>阈值" + stayThresholdSec + "s)，记入列表继续滑");
        closeBottomPopupSafely(W, H);
        return;
    }

    // 若剩余时间 <= stayThresholdSec 且已进入 targetJoinSec 报名点（或已不足 60 秒），立即点击报名！
    if (remainSec > curRoom.targetJoinSec) {
        closeBottomPopupSafely(W, H);
        return;
    }

    executeJoinInsidePopup(W, H, popTop, res, curRoom, remainSec, allowFanClub);
}

/**
 * 模式C在 <= 60 秒的房间原地守候报名并等待开奖结束
 */
function stayAndWaitDrawInModeC(W, H, curRoom, patrolList, stayThresholdSec) {
    while (true) {
        waitIfPaused();
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;

        // 检查是否已经弹出“未中奖/我知道了”或中奖结果框
        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            writeLog("[" + curRoom.name + "] 本轮开奖完毕，继续巡查");
            updateRightSideFloaty(curRoom.name, patrolList, "开奖完毕");
            sleepWithPauseCheck(1500);
            break;
        }

        // 若到了压哨秒数且尚未报名，点开福袋执行报名
        if (!curRoom.isJoined && remSec <= curRoom.targetJoinSec && remSec > 1) {
            let bag = findTopLeftFudai(W, H);
            if (bag) {
                updateRightSideFloaty(curRoom.name, patrolList, "立即报名(" + remSec + "s)");
                safeClick(bag.x, bag.y, 6, true);
                inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
                refreshStatUI();
            }
        }

        // 若倒计时已归零超过 8 秒且未见弹窗，检查最后一次结果框后退出守候
        if (remSec <= 0 && (now - curRoom.currentBagEndAt > 8000)) {
            checkAndClearResultPopup(W, H, curRoom);
            resetRoomBagState(curRoom);
            break;
        }

        humanBurstLike();
        let st = curRoom.isJoined ? ("已报名等开奖:" + remSec + "s") : ("守候报名:" + remSec + "s");
        updateRightSideFloaty(curRoom.name, patrolList, st);
        sleepWithPauseCheck(random(1800, 3000));
    }
}

function findUrgentRoomInModeC(patrolList, curPos, stayThresholdSec) {
    let now = Date.now();
    let bestIdx = -1;
    let minRem = 9999;

    for (let i = 0; i < patrolList.length; i++) {
        let r = patrolList[i];
        if (!r.isLive || r.isBadPrize) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            // 距离压哨阈值不足 20 秒（例如 <= 80 秒）且还没过期，优先赶过去
            if (rem > 12 && rem <= stayThresholdSec + 20 && rem < minRem) {
                minRem = rem;
                bestIdx = i;
            }
        }
    }
    return bestIdx;
}

// ==================== 7. 模式B与模式A引擎（已同步极速无阻塞升级） ====================

function runPatrolEngine() {
    let W = device.width;
    let H = device.height;
    let isDynamicMode = (storage.get("patrolMode", "fixed") === "dynamic");
    let targetMaxN = isDynamicMode ? storage.get("dynamicMaxN", 6) : 6;
    let enterWaitSec = storage.get("enterWaitSec", 12);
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

        let sniff = sniffCurrentRoomFast(W, H, activeRooms);
        if (sniff.rawCleanTitle) {
            curSniffedTitle = sniff.displayTitle;
            updateRightSideFloaty(curSniffedTitle, activeRooms, "已识别店名");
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
                            (newRem === 0 || newRem > activeRooms[curIdx].targetJoinSec + 25) &&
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
                        writeLog("非指定房[" + sniff.rawCleanTitle + "]，极速切换目标房");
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

        let curRoom = activeRooms[curIdx] || activeRooms[0];

        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            updateRightSideFloaty(curSniffedTitle, activeRooms, "开奖已清理");
            sleepWithPauseCheck(random(2500, 4000));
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
                updateRightSideFloaty(curSniffedTitle, activeRooms, inLastMinuteWindow ? "压哨点福袋" : "点开看礼品");
                safeClick(topBag.x, topBag.y, 6, true);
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

        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;
        let switchEnabled = storage.get("switchRoom", true);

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

        if (isDynamicMode && (curRoom.isBadPrize || curRoom.noBagPolls >= 3)) {
            addTempBlacklist(curRoom.name, 15);
            activeRooms.splice(curIdx, 1);
            curIdx = 0;
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

        if (isDynamicMode && switchEnabled && activeRooms.length < targetMaxN &&
            (remSec > curRoom.targetJoinSec + 25 || (remSec === 0 && curRoom.noBagPolls >= 1)) &&
            !hasUrgentRoomInQueue(activeRooms)) {
            discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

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
            let stuckMethod = storage.get("stuckRefreshMethod", "swipe");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "刷新卡福袋图标");
            refreshStuckBagInRoom(curRoom, activeRooms, W, H, enterWaitSec);
            continue;
        }

        humanBurstLike();

        let pMinMs = storage.get("pollMinSec", 2) * 1000;
        let pMaxMs = storage.get("pollMaxSec", 4) * 1000;
        let pollMs = random(pMinMs, pMaxMs);
        let stText = remSec > 0 ? ("正常监控(" + remSec + "s)") : "等待新福袋";
        updateRightSideFloaty(curSniffedTitle, activeRooms, stText);
        sleepWithPauseCheck(pollMs);
    }
}

// ==================== 8. 极速进房检测与零无障碍阻塞福袋识别 ====================

function waitRoomReadyPatiently(hintTitle, activeRooms, W, H, maxWaitSec) {
    let waitTotal = maxWaitSec || storage.get("enterWaitSec", 12);
    let start = Date.now();
    let displayTitle = hintTitle || "识别中..";

    while ((Date.now() - start) < waitTotal * 1000) {
        waitIfPaused();
        let sniff = sniffCurrentRoomFast(W, H, activeRooms);
        if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2) {
            displayTitle = sniff.displayTitle;
        }

        let elapsed = Math.round((Date.now() - start) / 1000);
        updateRightSideFloaty(displayTitle, activeRooms, "速扫福袋(" + elapsed + "/" + waitTotal + "s)");

        let bag = findTopLeftFudai(W, H);
        if (bag) {
            writeLog("进房 " + elapsed + "s 捕获福袋(" + (bag.tag || "图标") + ")");
            return bag;
        }
        sleepWithPauseCheck(500);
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
    swipe(sx, Math.floor(H * 0.76), ex, Math.floor(H * 0.20), random(320, 440));
    sleepWithPauseCheck(random(2200, 3000));
    swipe(ex, Math.floor(H * 0.22), sx, Math.floor(H * 0.78), random(320, 440));
    sleepWithPauseCheck(random(1000, 1500));

    waitRoomReadyPatiently(curRoom.name, activeRooms, W, H, enterWaitSec);
}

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

/**
 * 【极速左上角福袋检测 (<100ms)】：
 * 彻底移除之前 5 个会卡死数秒的 findOne() 无障碍节点查询，
 * 直接使用单次窄带 OCR + 20ms 粉紫色图标多点找色，福袋一出来立即秒级响应！
 */
function findTopLeftFudai(W, H) {
    // 1. 单次裁剪左上角挂件带 (X: 0~53% W, Y: 11.2%~18.8% H)，耗时仅 ~80ms
    let bandTop = Math.floor(H * 0.112);
    let bandHeight = Math.floor(H * 0.076);
    let bandWidth = Math.floor(W * 0.53);

    let res = recognizeRegion(0, bandTop, bandWidth, bandHeight);
    let statusFallback = null;

    for (let i = 0; i < res.length; i++) {
        let item = res[i];
        let t = item.text;
        let sec = parseFlexibleCountdownSec(t);
        if (sec > 3) {
            return {
                x: item.bounds.centerX(),
                y: item.bounds.centerY() + bandTop - 18,
                remainSec: sec,
                tag: "OCR:" + sec + "s"
            };
        }
        if (t.indexOf("待参") !== -1 || t.indexOf("已参") !== -1 || t.indexOf("参与") !== -1 || t.indexOf("福袋") !== -1) {
            statusFallback = {
                x: item.bounds.centerX(),
                y: item.bounds.centerY() + bandTop - 18,
                remainSec: 0,
                tag: "OCR:" + t
            };
        }
    }

    if (statusFallback) return statusFallback;

    // 2. 毫秒级粉紫色福袋图标找色兜底 (~20ms)
    return findFudaiIconByColor(W, H);
}

// ==================== 9. 列表双列聚类扫描与直播流内滑动切房 ====================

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

        let cards = scanTwoColumnLiveList(W, H);
        for (let i = 0; i < cards.length; i++) {
            let card = cards[i];
            if (isStrictRoomMatch(card.fullCardText, targetRoom) || isStrictRoomMatch(card.shopTitle, targetRoom)) {
                writeLog("列表匹配成功[" + targetRoom.name + "]，点击进入");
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
    let maxSwipes = storage.get("maxSwipeCount", 6);
    for (let step = 1; step <= maxSwipes; step++) {
        waitIfPaused();
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(300, 420));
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
        swipe(sx, Math.floor(H * 0.22), ex, Math.floor(H * 0.78), random(300, 420));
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
    let method = storage.get("switchMethod", "swipe");
    if (method === "swipe") {
        if (switchBySwipeUpDown(targetRoom, activeRooms, W, H)) {
            return true;
        }
        writeLog("直播间内滑动未找到目标房，使用关注列表兜底");
    }
    return switchByCloseToLiveList(targetRoom, activeRooms, W, H);
}

// ==================== 10. 弹窗内礼品核验与报名公用模块 ====================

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

function executeJoinInsidePopup(W, H, popTop, res, curRoom, remainSec, allowFanClub) {
    if (allowFanClub) {
        for (let i = 0; i < res.length; i++) {
            let t = res[i].text;
            let absY = res[i].bounds.centerY() + popTop;
            if (absY >= H * 0.78 && (t.indexOf("加入粉丝团") !== -1 || t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("去加入") !== -1)) {
                writeLog("自动点击[" + t + "]...");
                safeClick(res[i].bounds.centerX(), absY, 10, true);
                handlePossibleSecondaryPrompt(W, H, true);
                sleepWithPauseCheck(1000);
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
            writeLog("点击报名(" + remainSec + "s): " + txt);
            safeClick(btnX, btnY, 10, true);

            handlePossibleSecondaryPrompt(W, H, allowFanClub);

            if (storage.get("reopenVerify", true)) {
                sleepWithPauseCheck(1000);
                let bagAgain = findTopLeftFudai(W, H);
                if (bagAgain) {
                    writeLog("二次点开福袋核实是否报名成功...");
                    safeClick(bagAgain.x, bagAgain.y, 6, true);
                    let verifyRes = recognizeRegion(0, Math.floor(H * 0.65), W, Math.floor(H * 0.32));
                    let verifyText = verifyRes.map(r => r.text).join(" ");
                    if (verifyText.indexOf("任务已完成") !== -1 || verifyText.indexOf("请勿离开直播间") !== -1 || verifyText.indexOf("等待开奖") !== -1) {
                        curRoom.isJoined = true;
                        storage.put("joinCount", storage.get("joinCount", 0) + 1);
                        writeLog("✅ 二次开窗核验通过！已锁房等开奖");
                    } else {
                        writeLog("⚠️ 二次核验未见完成标志，下一轮重试");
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

function inspectAndJoinInsidePopup(W, H, curRoom) {
    let stayThresholdSec = storage.get("stayThresholdSec", 60);
    inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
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
        sleepWithPauseCheck(500);
        let retrySniff = sniffCurrentRoomFast(W, H, activeRooms);
        rawTitle = retrySniff.rawCleanTitle || "";
    }

    if (rawTitle.length >= 2) {
        let existIdx = findExistingRoomIndex(rawTitle, activeRooms);
        if (existIdx !== -1) {
            return { addedIdx: existIdx };
        }
        if (isInTempBlacklist(rawTitle)) {
            return { addedIdx: -1 };
        }
    }

    let topBag = findTopLeftFudai(W, H);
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

    safeClick(topBag.x, topBag.y, 6, true);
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
        closeBottomPopupSafely(W, H);
        addTempBlacklist(rawTitle, 20);
        return { addedIdx: -1 };
    }

    if (storage.get("onlyTargetPrize", true) && !checkIsTargetPrize(prizeAreaText)) {
        closeBottomPopupSafely(W, H);
        addTempBlacklist(rawTitle, 20);
        return { addedIdx: -1 };
    }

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
    writeLog("🎯 纳入第" + activeRooms.length + "间: " + roomName);

    if (parsedSec > 0 && parsedSec <= newRoom.targetJoinSec) {
        inspectAndJoinInsidePopup(W, H, newRoom);
    } else {
        closeBottomPopupSafely(W, H);
    }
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
                          fullTxt.indexOf("具") !== -1 || fullTxt.indexOf("户外") !== -1 || fullTxt.indexOf("BKK") !== -1);
            if (!isShop) continue;

            if (isInTempBlacklist(fullTxt) || isInTempBlacklist(titleTxt)) continue;

            if (findExistingRoomIndex(titleTxt, activeRooms) !== -1 || findExistingRoomIndex(fullTxt, activeRooms) !== -1) {
                continue;
            }

            let cleanHint = titleTxt.replace(/卖货|\.\.\./g, "").slice(0, 8);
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
    let method = storage.get("switchMethod", "swipe");
    if (method === "swipe") {
        let sx = Math.floor(W * 0.5) + random(-35, 35);
        let ex = Math.floor(W * 0.5) + random(-35, 35);
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.20), random(300, 420));
        sleepWithPauseCheck(random(650, 950));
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
            safeClick(res[i].bounds.centerX(), res[i].bounds.centerY() + offsetY, 10, true);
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