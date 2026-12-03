"ui";

/**
 * 抖音鱼竿/通用多直播间福袋助手 v12.0 (模式C深度进化终极版)
 *
 * 本版核心升级：
 * 1. [非目标礼品房间“见名秒滑过”]
 *    - 一旦某房间检测为非目标礼品，记入免检记忆库(默认30分钟内有效，UI可调)；
 *    - 后续上下滑经过该房间时，0.6秒认出左上角店名后不等待、不点福袋，立即秒滑到下一间！
 * 2. [彻底根治“从最后一个房间往上滑有时滑不到第1个房间”]
 *    - 修复单次滑空被误判为列表顶端的Bug：滑动后若店名未变，自动关闭潜在弹窗并以大跨度手势(18%<->84% H)重试最多3次；
 *    - 1号房店名强锚定(Anchor Room 1)：向上滑回时强制核对左上角店名是否真正回到 1号房(patrolList[0])，未到1号房绝不半路提前折返！
 * 3. [软件逻辑专家级 5 大防漏机制]
 *    - ① 急件直达快车道：巡查其他房时若某已知鱼竿房即将进入60秒窗口，立即中断等待，连续快滑直达目标房(中途房间全部免检秒过)；
 *    - ② 已知鱼竿房免重复开窗：同一轮已验明是鱼竿且时间>60秒的房间，路过时不再重复点开福袋弹窗；
 *    - ③ 全知态智能驻留：当所有X个房间均已探明且其他房均为非目标礼品时，自动驻留在最快开奖的鱼竿房，杜绝无限空转疯滑；
 *    - ④ 动态关播位置递增对齐：中途2号房或5号房关播消失时，列表序号与店名自动向上递增对齐；
 *    - ⑤ 右侧零空隙悬浮窗集成【暂停/继续】与【结束】实体按钮。
 */

let storage = storages.create("fishing_rod_fudai_v120");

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
            <text text="抖音多直播间福袋助手 v12.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

            {/* 一、巡查模式选择 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、选择巡查模式" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="patrolModeGroup" orientation="vertical">
                        <radio id="modeSequential" text="模式C(推荐)：关注流顺序上下滑模式 (从第1个直播间进入，上下滑X个房间，非目标见名秒滑过)" checked="{{storage.get('patrolMode', 'sequential') === 'sequential'}}" textSize="12sp"/>
                        <radio id="modeFixed" text="模式B：指定名单模式 (按下方勾选的1~6个指定直播间切换)" checked="{{storage.get('patrolMode', 'sequential') === 'fixed'}}" textSize="12sp"/>
                        <radio id="modeDynamic" text="模式A：关注列表自动搜寻模式 (退回列表挑满N个目标房)" checked="{{storage.get('patrolMode', 'sequential') === 'dynamic'}}" textSize="12sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical" bg="#E8F5E9" padding="6 4" marginTop="4">
                        <text text="【模式C/A】巡查房间数 X：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="dynamicMaxN" inputType="number" text="{{storage.get('dynamicMaxN', '6')}}" w="42dp" textSize="13sp" gravity="center"/>
                        <text text="个 | 留房报名阈值：" textSize="12sp" textColor="#1B5E20"/>
                        <input id="stayThresholdSec" inputType="number" text="{{storage.get('stayThresholdSec', '60')}}" w="45dp" textSize="13sp" gravity="center"/>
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

            {/* 二、检测间隔、粉丝团开关、压哨报名、奖品过滤与切房设置 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、检测速度、粉丝团、礼品过滤与压哨设置" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    
                    <horizontal gravity="center_vertical">
                        <text text="平时检测间隔：" textSize="12sp" w="95dp"/>
                        <input id="pollMinSec" inputType="number" text="{{storage.get('pollMinSec', '2')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="pollMaxSec" inputType="number" text="{{storage.get('pollMaxSec', '4')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (进房期每0.45s极速扫)" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋：" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec', '10')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (福袋一出来0.45s内立即点开)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="压哨报名区间：" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '45')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '60')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒随机报名" textSize="12sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="autoJoinFanClubToggle" text="允许自动点击“加入粉丝团/购物粉丝团”(可能消耗1抖币)" checked="{{storage.get('autoJoinFanClub', false)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="onlyTargetPrizeToggle" text="开启礼品名称过滤 (非目标礼品自动标出并见名秒滑过)" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp" margin="0 2"/>
                    <horizontal gravity="center_vertical">
                        <text text="礼品必含词：" textSize="12sp" w="85dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', '钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿,钓杆,鱼杆,综合杆,单杆')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除干扰词：" textSize="12sp" w="85dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', '竿包,杆包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>

                    <Switch id="colorIconDetectToggle" text="开启福袋粉紫图标极速找色 (毫秒级响应福袋出现)" checked="{{storage.get('colorIconDetect', true)}}" textSize="12sp" margin="0 2"/>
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
                    <button id="resetStatBtn" text="清零统计与非目标免检缓存" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                </vertical>
            </card>

            <horizontal marginTop="6">
                <button id="startBtn" text="保存并启动脚本" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
                <button id="stopBtn" text="停止运行" w="105dp" h="46dp" textSize="14sp" marginLeft="8"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局状态、非目标免检记忆库与安全回收 ====================
let workThread = null;
let floatWindow = null;
let ocrEngine = null;
let isPaused = false;
let tempSkipBlacklist = {};
let badPrizeShopMap = {}; // 记录【非目标礼品】店铺特征词 -> 免检过期时间戳 (期间见名0秒直滑过)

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
    let step = 250;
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
    refreshStatUI();
    writeLog("统计数据与非目标礼品免检缓存已清零");
    toast("统计与非目标免检缓存已清零");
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

    let pMin = parseInt(ui.pollMinSec.text().trim()) || 2;
    let pMax = parseInt(ui.pollMaxSec.text().trim()) || 4;
    if (pMin > pMax) { let t = pMin; pMin = pMax; pMax = t; }
    storage.put("pollMinSec", Math.max(1, pMin));
    storage.put("pollMaxSec", Math.max(2, pMax));

    let waitS = parseInt(ui.enterWaitSec.text().trim()) || 10;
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
            badPrizeShopMap = {};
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
            } else if (isRoomPermanentBadPrize(r)) {
                statusSecondLine = "   非目标礼品(秒过)";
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

    sleepWithPauseCheck(fastMode ? random(650, 950) : random(1100, 2000));
}

function closeBottomPopupSafely(W, H) {
    safeClick(Math.floor(W * 0.28), Math.floor(H * 0.22), 10, true);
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

// ==================== 5. 非目标礼品持久化免检记忆与极速店名识别 ====================

/**
 * 将某个直播间标记为“非目标礼品免检房间”（默认30分钟内滑到该房间见名直接滑过，不检测福袋）
 */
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
        writeLog("已记入免检滑过[" + key1 + "](" + skipMinutes + "分内见名秒过)");
    }
}

/**
 * 检查某房间是否处于“非目标礼品免检期”
 */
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

function isSameShopName(nameA, nameB) {
    if (!nameA || !nameB) return false;
    let cleanA = String(nameA).replace(/\s+|\.\./g, "");
    let cleanB = String(nameB).replace(/\s+|\.\./g, "");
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
    let minS = storage.get("joinMinSec", 45);
    let maxS = storage.get("joinMaxSec", 60);
    return random(minS, maxS);
}

function createRoomEntry(slotIdx, name, matchKey) {
    let entry = {
        slotIdx: slotIdx,
        name: name,
        matchKey: sanitizeMatchKey(name, matchKey),
        currentBagEndAt: 0,
        targetJoinSec: generateRandomJoinSec(),
        inspectedBagId: "",
        isConfirmedRod: false,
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
    isRoomPermanentBadPrize(entry, name);
    return entry;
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

// ==================== 6. 【模式C深度进化版】：见名秒过 + 1号房强锚定 + 急件直达 ====================

function runModeCSequentialEngine() {
    let W = device.width;
    let H = device.height;
    let maxRoomsX = storage.get("dynamicMaxN", 6);
    let stayThresholdSec = storage.get("stayThresholdSec", 60);
    let enterWaitSec = storage.get("enterWaitSec", 10);

    let patrolList = []; // 顺序存放房间 1..X
    let curPos = 0;      // 当前房间在 patrolList 中的索引 (0 对应 1号房)
    let dir = 1;         // 1: 向下滑(去往 2..X号房), -1: 向上滑(回 1号房)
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

        // 步骤1：极速读取当前画面左上角的真实店名（0.6秒内完成）
        let sniff = sniffCurrentRoomFast(W, H, patrolList);
        if (!sniff.rawCleanTitle || sniff.rawCleanTitle.length < 2) {
            sleepWithPauseCheck(350);
            sniff = sniffCurrentRoomFast(W, H, patrolList);
        }
        let actualName = sniff.rawCleanTitle ? sniff.rawCleanTitle.slice(0, 9) : ("直播间" + (curPos + 1));

        // 步骤2：检查当前画面是否显示“直播已结束”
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

        // 步骤3：对齐或初始化当前 curPos 的房间对象
        if (patrolList.length === 0) {
            let firstRoom = createRoomEntry(0, actualName, extractDistinctShopKey(actualName) + "*");
            patrolList.push(firstRoom);
            curPos = 0;
        } else if (sniff.matchedIdx !== -1) {
            curPos = sniff.matchedIdx;
        } else if (curPos >= patrolList.length) {
            let nr = createRoomEntry(patrolList.length, actualName, extractDistinctShopKey(actualName) + "*");
            patrolList.push(nr);
            curPos = patrolList.length - 1;
        } else if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2) {
            patrolList[curPos].name = actualName;
        }

        let curRoom = patrolList[curPos];
        curRoom.lastEnterAt = Date.now();
        updateRightSideFloaty(curRoom.name, patrolList, "位置:" + (curPos + 1) + "/" + maxRoomsX);

        // 步骤4：【核心优化1：非目标礼品房间“见名秒滑过”】
        // 只要识别到当前房间处于“非目标礼品免检期”，不等待、不点福袋，0秒立即滑向下一间！
        if (isRoomPermanentBadPrize(curRoom, actualName)) {
            writeLog("[" + curRoom.name + "]为已知非目标礼品房，见名秒滑过！");
            updateRightSideFloaty(curRoom.name, patrolList, "非目标房秒滑过");
            let nextStep = advanceToNextRoomInModeC(W, H, patrolList, curPos, dir, maxRoomsX, stayThresholdSec);
            curPos = nextStep.newPos;
            dir = nextStep.newDir;
            continue;
        }

        // 步骤5：【核心优化2：急件直达快车道】
        // 如果队列中已经有另一个鱼竿房距离压哨阈值不足 18 秒(如 <= 78秒)，而当前房间并不是那个急件房，
        // 绝不在当前房间停留检测，立即连续快滑直达那个急件房！
        let urgentIdxNow = findUrgentRoomInModeC(patrolList, curPos, stayThresholdSec);
        if (urgentIdxNow !== -1 && urgentIdxNow !== curPos) {
            let targetDir = urgentIdxNow > curPos ? 1 : -1;
            writeLog("⚡ 急件直达：[" + patrolList[urgentIdxNow].name + "]即将到点，免检快滑赶回！");
            updateRightSideFloaty(curRoom.name, patrolList, "快滑赶往:" + patrolList[urgentIdxNow].name);
            let fastRes = stepSlideAndSyncQueue(W, H, patrolList, curPos, targetDir, maxRoomsX);
            curPos = fastRes.newPos;
            dir = fastRes.newDir;
            continue;
        }

        // 步骤6：【核心优化3：已知鱼竿房“免重复开窗”】
        // 如果当前房间在本轮已经点开确认过是鱼竿(isConfirmedRod)，且倒计时还剩 > stayThresholdSec + 10秒，
        // 则无需再次点开福袋弹窗！只需看一眼是否需要驻留或直接滑去下一间
        let remKnown = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;
        if (curRoom.isConfirmedRod && !curRoom.isBadPrize && remKnown > stayThresholdSec + 10) {
            lastFoundBagGlobalAt = Date.now();
            curRoom.lastCheckedAt = Date.now();
            // 如果所有 X 个房间都已经探明，且没有其他房间需要探查，直接驻留在最快开奖的鱼竿房，防止无限空滑！
            if (shouldParkInCurrentRodRoom(patrolList, curPos, maxRoomsX)) {
                writeLog("全列表已探明，在[" + curRoom.name + "]阶段驻留(" + remKnown + "s)");
                parkBrieflyInRodRoom(W, H, curRoom, patrolList, stayThresholdSec, 25);
                continue;
            }
            writeLog("[" + curRoom.name + "]已知鱼竿剩余" + remKnown + "s，免开窗继续巡查");
            let nextStep = advanceToNextRoomInModeC(W, H, patrolList, curPos, dir, maxRoomsX, stayThresholdSec);
            curPos = nextStep.newPos;
            dir = nextStep.newDir;
            continue;
        }

        // 步骤7：清理可能存在的开奖结果弹窗
        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            updateRightSideFloaty(curRoom.name, patrolList, "开奖已清理");
            sleepWithPauseCheck(random(2000, 3000));
        }

        // 步骤8：极速检测左上角福袋（每 0.45 秒扫描一次，福袋一出来立即捕获）
        let topBag = waitBagFastInModeC(curRoom, patrolList, W, H, enterWaitSec, stayThresholdSec);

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
            let needInspect = (curRoom.inspectedBagId !== curBagId) || !curRoom.isConfirmedRod || (curRoom.currentBagEndAt <= Date.now());
            let remNow = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 999;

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

        // 步骤9：决策是【留在原地等开奖】还是【滑向下一间】
        let remSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;

        // 若是目标鱼竿礼品且剩余时间 <= stayThresholdSec (默认60秒) 或已报名 -> 留在原地报名并等开奖！
        if (!curRoom.isBadPrize && remSec > 0 && (curRoom.isJoined || remSec <= stayThresholdSec)) {
            writeLog("[" + curRoom.name + "] 剩余 " + remSec + "s (<=阈值" + stayThresholdSec + "s)，留原地等开奖");
            stayAndWaitDrawInModeC(W, H, curRoom, patrolList, stayThresholdSec);
            continue;
        }

        // 若全列表所有 X 个房间均已探明，且当前房就是最快开奖的鱼竿房，短暂驻留防无限空滑
        if (!curRoom.isBadPrize && remSec > stayThresholdSec && shouldParkInCurrentRodRoom(patrolList, curPos, maxRoomsX)) {
            parkBrieflyInRodRoom(W, H, curRoom, patrolList, stayThresholdSec, 25);
            continue;
        }

        // 否则推进到下一个房间
        let nextStep = advanceToNextRoomInModeC(W, H, patrolList, curPos, dir, maxRoomsX, stayThresholdSec);
        curPos = nextStep.newPos;
        dir = nextStep.newDir;
    }
}

/**
 * 判断是否所有 X 个房间都已探明且当前房间就是唯一/最快开奖的鱼竿房（避免在其他5个全是非目标房时无限空滑）
 */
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
        // 如果还有从未检查过的房间，或者“暂无福袋”但距离上次检查已超过 40 秒的房间，不去驻留，继续巡查
        if (r.lastCheckedAt === 0) return false;
        if (r.currentBagEndAt <= now && (now - r.lastCheckedAt > 40000)) return false;
        // 如果有比当前房间更早开奖的鱼竿房，不去驻留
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
        if (rem <= stayThresholdSec + 5) break; // 即将进入报名线，交回主循环立即锁房报名
        humanBurstLike();
        updateRightSideFloaty(curRoom.name, patrolList, "驻留守候(" + rem + "s)");
        sleepWithPauseCheck(2500);
    }
}

function advanceToNextRoomInModeC(W, H, patrolList, curPos, dir, maxRoomsX, stayThresholdSec) {
    // 1. 优先检查是否有急件房间
    let urgentIdx = findUrgentRoomInModeC(patrolList, curPos, stayThresholdSec);
    if (urgentIdx !== -1 && urgentIdx !== curPos) {
        let targetDir = urgentIdx > curPos ? 1 : -1;
        return stepSlideAndSyncQueue(W, H, patrolList, curPos, targetDir, maxRoomsX);
    }

    // 2. 边界调头控制（关键修复：当向上滑回 curPos === 0 时，必须确认左上角真名确实是 1号房 才允许调头向下！）
    if (dir === 1 && curPos >= maxRoomsX - 1) {
        dir = -1;
    } else if (dir === -1 && curPos <= 0) {
        // 核对当前画面是否真的已经回到了 1号房(patrolList[0])
        let sf = sniffCurrentRoomFast(W, H, patrolList);
        if (patrolList.length > 0 && sf.rawCleanTitle && !isSameShopName(sf.rawCleanTitle, patrolList[0].name)) {
            writeLog("计数已到1号但画面为[" + sf.rawCleanTitle + "]，继续向上补滑找回1号房[" + patrolList[0].name + "]");
            return forceSlideUpToAnchorRoom1(W, H, patrolList, maxRoomsX);
        }
        dir = 1;
    }

    return stepSlideAndSyncQueue(W, H, patrolList, curPos, dir, maxRoomsX);
}

/**
 * 【专治“从最后一个房间往上滑有时滑不到第1个房间”】：
 * 当向上滑回计数归零但画面还不是 1号房 时，连续向上执行强力滑动（最多 4 次），直到找到 1号房 或确认到达物理最顶端！
 */
function forceSlideUpToAnchorRoom1(W, H, patrolList, maxRoomsX) {
    let targetRoom1Name = patrolList[0].name;
    let lastSeenName = "";

    for (let retry = 1; retry <= 4; retry++) {
        waitIfPaused();
        closeBottomPopupSafely(W, H);
        // 使用大跨度有力下滑手势 (手指从屏幕上方 18% 拉到下方 84%，耗时 480ms)，确保100%触发向上切房
        let sx = Math.floor(W * 0.5) + random(-25, 25);
        let ex = Math.floor(W * 0.5) + random(-25, 25);
        swipe(sx, Math.floor(H * 0.18), ex, Math.floor(H * 0.84), 480);
        sleepWithPauseCheck(850);

        let sf = sniffCurrentRoomFast(W, H, patrolList);
        let curName = sf.rawCleanTitle ? sf.rawCleanTitle.slice(0, 9) : "";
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

/**
 * 执行一次确保成功的上下滑动（若因弹窗未关或视频刚加载导致滑空，自动重试最多 3 次！）
 */
function performVerifiedSwipe(W, H, dir, prevName, patrolList) {
    let actualName = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
        waitIfPaused();
        if (attempt > 1) {
            // 第1次没滑走，说明可能有半屏弹窗未关严或刚进房卡顿，先点左上空白处清场再加大滑动幅度
            closeBottomPopupSafely(W, H);
            sleepWithPauseCheck(300);
        }

        let sx = Math.floor(W * 0.5) + random(-25, 25);
        let ex = Math.floor(W * 0.5) + random(-25, 25);
        let duration = (attempt === 1) ? random(340, 440) : 500;

        if (dir === 1) {
            // 向下滑（去往下一间，手指从下 82% 推到上 18%）
            swipe(sx, Math.floor(H * 0.82), ex, Math.floor(H * 0.18), duration);
        } else {
            // 向上滑（回上一间，手指从上 18% 拉到下 82%）
            swipe(sx, Math.floor(H * 0.18), ex, Math.floor(H * 0.82), duration);
        }

        sleepWithPauseCheck(attempt === 1 ? 650 : 850);
        let sniff = sniffCurrentRoomFast(W, H, patrolList);
        if (!sniff.rawCleanTitle || sniff.rawCleanTitle.length < 2) {
            sleepWithPauseCheck(400);
            sniff = sniffCurrentRoomFast(W, H, patrolList);
        }
        actualName = sniff.rawCleanTitle ? sniff.rawCleanTitle.slice(0, 9) : "";

        // 只要店名发生了改变，说明滑动成功，立即跳出重试！
        if (!prevName || (actualName && !isSameShopName(actualName, prevName))) {
            return { moved: true, actualName: actualName };
        }
        writeLog("滑动未翻页(仍在" + prevName + ")，执行第" + (attempt + 1) + "次强力补滑...");
    }

    // 连续 3 次强力滑动店名都未变，说明确实到达了关注直播流的物理最顶端或最底端！
    return { moved: false, actualName: actualName };
}

/**
 * 模式C核心：单步滑动并动态同步关播房间队列（含滑空重试与1号房锚定）
 */
function stepSlideAndSyncQueue(W, H, patrolList, curPos, dir, maxRoomsX) {
    waitIfPaused();
    let prevName = (curPos >= 0 && curPos < patrolList.length) ? patrolList[curPos].name : "";

    let statusHint = (dir === 1) ? ("下滑至第" + (curPos + 2) + "间..") : ("上滑回第" + curPos + "间..");
    updateRightSideFloaty(prevName, patrolList, statusHint);

    let swipeRes = performVerifiedSwipe(W, H, dir, prevName, patrolList);
    let actualName = swipeRes.actualName;

    // 若滑入的房间恰好显示“直播已结束”，剔除该位置并继续顺向滑一步
    if (checkIsStreamClosedFast(W, H)) {
        let closedPos = curPos + dir;
        if (closedPos >= 0 && closedPos < patrolList.length) {
            writeLog("[" + patrolList[closedPos].name + "]已关播，列表自动向上递增对齐");
            patrolList.splice(closedPos, 1);
        }
        return stepSlideAndSyncQueue(W, H, patrolList, Math.max(0, Math.min(curPos, patrolList.length - 1)), dir, maxRoomsX);
    }

    // 情况1：连续 3 次强力滑动后依然停留在原房间（确认到达物理顶端或底端）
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

    // 情况2：向上滑（dir === -1，从 curPos 滑向 curPos - 1）
    if (dir === -1) {
        let expectedPos = Math.max(0, curPos - 1);
        if (expectedPos < patrolList.length && actualName) {
            if (isSameShopName(actualName, patrolList[expectedPos].name)) {
                // 如果 expectedPos === 0，已经成功回到1号房，下一步调头向下(1)；否则继续向上(-1)
                return { newPos: expectedPos, newDir: (expectedPos === 0 ? 1 : -1) };
            }
            // 检查是否因为中间房间(如2号房)已关闭，直接滑到了更上面的房间(如1号房 k < expectedPos)
            let matchedUpperIdx = -1;
            for (let k = expectedPos - 1; k >= 0; k--) {
                if (isSameShopName(actualName, patrolList[k].name)) {
                    matchedUpperIdx = k;
                    break;
                }
            }
            if (matchedUpperIdx !== -1) {
                let removedCount = curPos - matchedUpperIdx - 1;
                writeLog("检测到上方中间 " + removedCount + " 个房间已关闭，列表位置自动向上递增对齐！");
                patrolList.splice(matchedUpperIdx + 1, removedCount);
                return { newPos: matchedUpperIdx, newDir: (matchedUpperIdx === 0 ? 1 : -1) };
            } else {
                // 若 expectedPos === 0 但当前画面还不是原 1号房（可能是抖音上方新开播插入了房间，或之前多滑了一格），
                // 先尝试再向上补滑找回原 1号房！
                if (expectedPos === 0 && patrolList.length > 0 && !isSameShopName(actualName, patrolList[0].name)) {
                    return forceSlideUpToAnchorRoom1(W, H, patrolList, maxRoomsX);
                }
                patrolList[expectedPos].name = actualName;
                patrolList[expectedPos].matchKey = extractDistinctShopKey(actualName) + "*";
                isRoomPermanentBadPrize(patrolList[expectedPos], actualName);
                return { newPos: expectedPos, newDir: (expectedPos === 0 ? 1 : -1) };
            }
        }
        return { newPos: expectedPos, newDir: (expectedPos === 0 ? 1 : -1) };
    }

    // 情况3：向下滑（dir === 1，从 curPos 滑向 curPos + 1）
    let nextPos = curPos + 1;
    if (nextPos < patrolList.length && actualName) {
        if (isSameShopName(actualName, patrolList[nextPos].name)) {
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
            writeLog("检测到第 " + (nextPos + 1) + " 号房已关闭，后续房间自动向上递增对齐！");
            patrolList.splice(nextPos, removedCount);
            let nextDir = (nextPos >= maxRoomsX - 1) ? -1 : 1;
            return { newPos: nextPos, newDir: nextDir };
        } else {
            writeLog("第 " + (nextPos + 1) + " 号房更新为[" + actualName + "]");
            patrolList[nextPos] = createRoomEntry(nextPos, actualName, extractDistinctShopKey(actualName) + "*");
            let nextDir = (nextPos >= maxRoomsX - 1) ? -1 : 1;
            return { newPos: nextPos, newDir: nextDir };
        }
    } else {
        let roomTitle = actualName || ("直播间" + (nextPos + 1));
        let existIdx = findExistingRoomIndex(roomTitle, patrolList);
        if (existIdx !== -1) {
            let nextDir = (existIdx >= maxRoomsX - 1) ? -1 : 1;
            return { newPos: existIdx, newDir: nextDir };
        }
        let newEntry = createRoomEntry(nextPos, roomTitle, extractDistinctShopKey(roomTitle) + "*");
        patrolList.push(newEntry);
        let newIdx = patrolList.length - 1;
        let nextDir = (newIdx >= maxRoomsX - 1) ? -1 : 1;
        return { newPos: newIdx, newDir: nextDir };
    }
}

/**
 * 模式C极速福袋扫描器（每 0.45s 扫一次，期间若其他房进入急件窗口立即中断等待直达目标房）
 */
function waitBagFastInModeC(curRoom, patrolList, W, H, maxWaitSec, stayThresholdSec) {
    if (isRoomPermanentBadPrize(curRoom)) return null;

    let waitSec = (curRoom.lastCheckedAt > 0 && curRoom.currentBagEndAt === 0) ? Math.min(5, maxWaitSec) : maxWaitSec;
    let start = Date.now();

    while ((Date.now() - start) < waitSec * 1000) {
        waitIfPaused();
        let bag = findTopLeftFudai(W, H);
        if (bag) {
            return bag;
        }

        // 若等待期间其他已记录的鱼竿房间进入了紧急报名窗口，立即中断当前等待赶过去！
        let urgentIdx = findUrgentRoomInModeC(patrolList, -1, stayThresholdSec);
        if (urgentIdx !== -1 && patrolList[urgentIdx].name !== curRoom.name) {
            writeLog("其他房[" + patrolList[urgentIdx].name + "]进入紧急窗口，中断当前等待！");
            return null;
        }

        if (curRoom.name.indexOf("直播间") === 0) {
            let sf = sniffCurrentRoomFast(W, H, patrolList);
            if (sf.rawCleanTitle && sf.rawCleanTitle.length >= 2) {
                curRoom.name = sf.rawCleanTitle.slice(0, 9);
                if (isRoomPermanentBadPrize(curRoom, curRoom.name)) return null;
            }
        }

        let elapsed = ((Date.now() - start) / 1000).toFixed(0);
        updateRightSideFloaty(curRoom.name, patrolList, "速扫福袋(" + elapsed + "/" + waitSec + "s)");
        sleepWithPauseCheck(420);
    }
    return null;
}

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
            curRoom.isConfirmedRod = true;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("弹窗核实已报名 [" + curRoom.name + "]，统计+1");
        }
        closeBottomPopupSafely(W, H);
        return;
    }

    // 检查礼品名称是否匹配必含词（若不匹配，调用 markRoomAsBadPrize 记入免检库，后续经过直接秒滑过！）
    if (storage.get("onlyTargetPrize", true) && (fullPopupText.indexOf("福袋") !== -1 || fullPopupText.indexOf("参考价值") !== -1 || fullPopupText.indexOf("免费购") !== -1)) {
        if (!checkIsTargetPrize(prizeAreaText)) {
            markRoomAsBadPrize(curRoom, curRoom.name);
            writeLog("[" + curRoom.name + "] 非目标礼品(" + prizeAreaText.trim().slice(0, 8) + ")，后续见名秒滑过");
            closeBottomPopupSafely(W, H);
            return;
        } else {
            curRoom.isBadPrize = false;
            curRoom.isConfirmedRod = true;
        }
    } else {
        curRoom.isConfirmedRod = true;
    }

    let allowFanClub = storage.get("autoJoinFanClub", false);
    if (!allowFanClub && isFanClubRequiredAndUnmet(res, fullPopupText)) {
        markRoomAsBadPrize(curRoom, curRoom.name);
        writeLog("需加入粉丝团(开关未开)，记入免检秒滑过");
        closeBottomPopupSafely(W, H);
        return;
    }

    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;

    if (remainSec > stayThresholdSec) {
        writeLog("[" + curRoom.name + "] 鱼竿匹配，剩余 " + remainSec + "s (>阈值" + stayThresholdSec + "s)，记入列表继续滑");
        closeBottomPopupSafely(W, H);
        return;
    }

    if (remainSec > curRoom.targetJoinSec) {
        closeBottomPopupSafely(W, H);
        return;
    }

    executeJoinInsidePopup(W, H, popTop, res, curRoom, remainSec, allowFanClub);
}

function stayAndWaitDrawInModeC(W, H, curRoom, patrolList, stayThresholdSec) {
    while (true) {
        waitIfPaused();
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;

        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            writeLog("[" + curRoom.name + "] 本轮开奖完毕，等待 6s 看是否连发新福袋");
            updateRightSideFloaty(curRoom.name, patrolList, "开奖完毕等新袋");
            sleepWithPauseCheck(5500);
            break;
        }

        if (!curRoom.isJoined && remSec <= curRoom.targetJoinSec && remSec > 1) {
            let bag = findTopLeftFudai(W, H);
            if (bag) {
                updateRightSideFloaty(curRoom.name, patrolList, "立即报名(" + remSec + "s)");
                safeClick(bag.x, bag.y, 6, true);
                inspectAndJoinInsidePopupModeC(W, H, curRoom, stayThresholdSec);
                refreshStatUI();
            }
        }

        if (remSec <= 0 && (now - curRoom.currentBagEndAt > 7000)) {
            checkAndClearResultPopup(W, H, curRoom);
            resetRoomBagState(curRoom);
            break;
        }

        humanBurstLike();
        let st = curRoom.isJoined ? ("已报名等开奖:" + remSec + "s") : ("守候报名:" + remSec + "s");
        updateRightSideFloaty(curRoom.name, patrolList, st);
        sleepWithPauseCheck(random(1600, 2800));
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
            // 距离压哨阈值不足 18 秒（例如 <= 78 秒）且尚未过期，触发急件直达
            if (rem > 10 && rem <= stayThresholdSec + 18 && rem < minRem) {
                minRem = rem;
                bestIdx = i;
            }
        }
    }
    return bestIdx;
}

// ==================== 7. 模式B与模式A引擎 ====================

function runPatrolEngine() {
    let W = device.width;
    let H = device.height;
    let isDynamicMode = (storage.get("patrolMode", "fixed") === "dynamic");
    let targetMaxN = isDynamicMode ? storage.get("dynamicMaxN", 6) : 6;
    let enterWaitSec = storage.get("enterWaitSec", 10);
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

        if (isRoomPermanentBadPrize(curRoom, curSniffedTitle)) {
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, curIdx, W, H, enterWaitSec);
            continue;
        }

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
            let needOpenInspect = (curRoom.inspectedBagId !== curBagId) || !curRoom.isConfirmedRod || (topBag.remainSec === 0 && curRoom.currentBagEndAt <= Date.now());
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

// ==================== 8. 极速进房检测与零阻塞福袋识别 ====================

function waitRoomReadyPatiently(hintTitle, activeRooms, W, H, maxWaitSec) {
    let waitTotal = maxWaitSec || storage.get("enterWaitSec", 10);
    let start = Date.now();
    let displayTitle = hintTitle || "识别中..";

    while ((Date.now() - start) < waitTotal * 1000) {
        waitIfPaused();
        let sniff = sniffCurrentRoomFast(W, H, activeRooms);
        if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2) {
            displayTitle = sniff.displayTitle;
            if (isRoomPermanentBadPrize(null, sniff.rawCleanTitle)) {
                return null;
            }
        }

        let elapsed = Math.round((Date.now() - start) / 1000);
        updateRightSideFloaty(displayTitle, activeRooms, "速扫福袋(" + elapsed + "/" + waitTotal + "s)");

        let bag = findTopLeftFudai(W, H);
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
    let method = storage.get("switchMethod", "swipe");
    if (method === "swipe") {
        if (switchBySwipeUpDown(targetRoom, activeRooms, W, H)) {
            return true;
        }
        writeLog("直播间内滑动未找到目标房，使用关注列表兜底");
    }
    return switchByCloseToLiveList(targetRoom, activeRooms, W, H);
}

// ==================== 10. 弹窗内礼品核验、免检标记与报名公用模块 ====================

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
                        curRoom.isConfirmedRod = true;
                        storage.put("joinCount", storage.get("joinCount", 0) + 1);
                        writeLog("✅ 二次开窗核验通过！已锁房等开奖");
                    } else {
                        writeLog("⚠️ 二次核验未见完成标志，下一轮重试");
                    }
                    closeBottomPopupSafely(W, H);
                }
            } else {
                curRoom.isJoined = true;
                curRoom.isConfirmedRod = true;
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
        if (isInTempBlacklist(rawTitle) || isRoomPermanentBadPrize(null, rawTitle)) {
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
        markRoomAsBadPrize(null, rawTitle);
        return { addedIdx: -1 };
    }

    if (storage.get("onlyTargetPrize", true) && !checkIsTargetPrize(prizeAreaText)) {
        closeBottomPopupSafely(W, H);
        markRoomAsBadPrize(null, rawTitle);
        return { addedIdx: -1 };
    }

    let roomName = rawTitle ? rawTitle.slice(0, 9) : ("目标店" + (activeRooms.length + 1));
    let duplicateIdx = findExistingRoomIndex(roomName, activeRooms);
    if (duplicateIdx !== -1) {
        let existRoom = activeRooms[duplicateIdx];
        if (parsedSec > 0) existRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
        existRoom.isConfirmedRod = true;
        existRoom.lastCheckedAt = Date.now();
        closeBottomPopupSafely(W, H);
        return { addedIdx: duplicateIdx };
    }

    let distinctPrefix = extractDistinctShopKey(rawTitle) || roomName.slice(0, 4);
    let newRoom = createRoomEntry(activeRooms.length, roomName, distinctPrefix + "*");
    if (parsedSec > 0) newRoom.currentBagEndAt = Date.now() + parsedSec * 1000;
    newRoom.inspectedBagId = computeBagId(newRoom.name, newRoom.currentBagEndAt);
    newRoom.isConfirmedRod = true;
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

            if (isInTempBlacklist(fullTxt) || isInTempBlacklist(titleTxt) ||
                isRoomPermanentBadPrize(null, fullTxt) || isRoomPermanentBadPrize(null, titleTxt)) {
                continue;
            }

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
    let method = storage.get("switchMethod", "swipe");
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
 * 【重要修复】：绝不清除处于有效期内的非目标礼品标记(isBadPrize / badPrizeUntil)！
 */
function resetRoomBagState(room) {
    room.currentBagEndAt = 0;
    room.inspectedBagId = "";
    room.isConfirmedRod = false;
    room.isJoined = false;
    room.targetJoinSec = generateRandomJoinSec();
    // 保留非目标礼品免检状态，除非已过30分钟免检期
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
            if (rem > 22 && rem <= 90 && rem < curRem - 12) {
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
        if (!r.isLive || isRoomPermanentBadPrize(r)) continue;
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