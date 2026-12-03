"ui";

/**
 * 抖音关注列表全自动福袋助手 ide v3.0 (高能实战终极版)
 * (文件版本: ide v3.js)
 *
 * 本次针对用户实战核心痛点的重大架构升级：
 * 1. [绝对排除左上角“券/领券/红包/优惠”图标，专抢福袋]
 *    - 建立券与营销活动关键词黑名单(券/优惠券/领券/满减/折扣/补贴/立减/抢券/消费券/红包等)；
 *    - 实时建立券禁点区域(forbiddenCouponZones)，OCR与节点扫描坚决避开券区，绝不误触券；
 *    - 误入券弹窗毫秒级自动关闭并动态拉黑该落点坐标，确保只锁定真正的“福袋”！
 * 2. [破解“开奖后是等新袋还是去更近房间”的两难决策与新福袋不显示Bug]
 *    - 开奖后自动比对全局：若其他房间在阈值内(如<=3.5分钟)有即将开奖的福袋，立即切往最近房间，绝不傻等5分钟；
 *    - 若其他房间时间均更长或无袋，本房间新福袋最具价值：此时自动执行“上下滑强刷一次重回本房”，
 *      彻底破解抖音旧福袋开奖后新福袋卡死不渲染的客户端恶性Bug！强刷后原地等12秒精准捕获新福袋。
 * 3. [进房12秒延迟等待与空档期自动重扫未检测房间]
 *    - 进房默认耐心等待 12 秒(抖音福袋通常在12秒左右才渲染完成)，一旦检测到福袋立即提前结束等待；
 *    - 巧妙利用开奖前2~4分钟的空档期，自动回访之前“未检出福袋”的房间重新检测，不错过任何延迟上架的福袋！
 * 4. [完美继承 ide v1/v2 全部硬核实机验证成果]
 *    - 列表安全顶部检测(0下拉、绝不触发刷新打乱列表)；
 *    - 汉鼎官方旗舰店、汉鼎户外旗舰店、沃鼎、富源百川双列垂直聚类与慢速平滑找房；
 *    - 压哨参与按钮无障碍+多关键词OCR+底部坐标三重兜底，100%自动点击参与！
 */

let storage = storages.create("fishing_fudai_ide_v3");

// 预设的 6 个固定直播间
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
            <text text="抖音关注列表福袋助手 ide v3.0" textSize="20sp" textColor="#1A1A1A" textStyle="bold" marginBottom="6"/>

            {/* 一、巡查模式选择 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、选择巡查模式" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="patrolModeGroup" orientation="vertical">
                        <radio id="modeFixed" text="模式A：指定名单模式 (严格巡查下方勾选的关注直播间，推荐)" checked="{{storage.get('patrolMode', 'fixed') === 'fixed'}}" textSize="12sp"/>
                        <radio id="modeDynamic" text="模式B：全自动巡查模式 (自动探测列表内有福袋的主播凑满N个)" checked="{{storage.get('patrolMode', 'fixed') === 'dynamic'}}" textSize="12sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical" bg="#EEF6FF" padding="6 4" marginTop="4">
                        <text text="【模式B设置】自动巡查目标直播间数量：" textSize="12sp" textColor="#0055AA"/>
                        <input id="dynamicMaxN" inputType="number" text="{{storage.get('dynamicMaxN', '6')}}" w="45dp" textSize="13sp" gravity="center"/>
                        <text text="个" textSize="12sp" textColor="#0055AA"/>
                    </horizontal>

                    <horizontal gravity="center_vertical" marginTop="6">
                        <text text="【模式A设置】关注直播间列表 (按品牌与特征严格识别)：" textSize="11sp" textColor="#666666" w="0dp" layout_weight="1"/>
                        <button id="restoreDefaultRoomsBtn" text="恢复默认词" style="Widget.AppCompat.Button.Borderless" w="auto" h="30dp" textSize="11sp"/>
                    </horizontal>

                    {/* 6 个直播间配置卡槽 */}
                    <vertical bg="#FAFAFA" padding="4" marginTop="2">
                        {/* 0号 */}
                        <horizontal gravity="center_vertical">
                            <checkbox id="chk0" checked="{{getFixedRoomCfg(0).enabled}}" w="32dp"/>
                            <text text="1." textSize="12sp" textColor="#555555" w="16dp"/>
                            <input id="name0" text="{{getFixedRoomCfg(0).name}}" textSize="12sp" w="110dp" singleLine="true"/>
                            <text text="特征:" textSize="11sp" textColor="#888888" marginLeft="4dp"/>
                            <input id="key0" text="{{getFixedRoomCfg(0).matchKey}}" textSize="11sp" w="*" singleLine="true"/>
                        </horizontal>
                        {/* 1号 */}
                        <horizontal gravity="center_vertical">
                            <checkbox id="chk1" checked="{{getFixedRoomCfg(1).enabled}}" w="32dp"/>
                            <text text="2." textSize="12sp" textColor="#555555" w="16dp"/>
                            <input id="name1" text="{{getFixedRoomCfg(1).name}}" textSize="12sp" w="110dp" singleLine="true"/>
                            <text text="特征:" textSize="11sp" textColor="#888888" marginLeft="4dp"/>
                            <input id="key1" text="{{getFixedRoomCfg(1).matchKey}}" textSize="11sp" w="*" singleLine="true"/>
                        </horizontal>
                        {/* 2号 */}
                        <horizontal gravity="center_vertical">
                            <checkbox id="chk2" checked="{{getFixedRoomCfg(2).enabled}}" w="32dp"/>
                            <text text="3." textSize="12sp" textColor="#555555" w="16dp"/>
                            <input id="name2" text="{{getFixedRoomCfg(2).name}}" textSize="12sp" w="110dp" singleLine="true"/>
                            <text text="特征:" textSize="11sp" textColor="#888888" marginLeft="4dp"/>
                            <input id="key2" text="{{getFixedRoomCfg(2).matchKey}}" textSize="11sp" w="*" singleLine="true"/>
                        </horizontal>
                        {/* 3号 */}
                        <horizontal gravity="center_vertical">
                            <checkbox id="chk3" checked="{{getFixedRoomCfg(3).enabled}}" w="32dp"/>
                            <text text="4." textSize="12sp" textColor="#555555" w="16dp"/>
                            <input id="name3" text="{{getFixedRoomCfg(3).name}}" textSize="12sp" w="110dp" singleLine="true"/>
                            <text text="特征:" textSize="11sp" textColor="#888888" marginLeft="4dp"/>
                            <input id="key3" text="{{getFixedRoomCfg(3).matchKey}}" textSize="11sp" w="*" singleLine="true"/>
                        </horizontal>
                        {/* 4号 */}
                        <horizontal gravity="center_vertical">
                            <checkbox id="chk4" checked="{{getFixedRoomCfg(4).enabled}}" w="32dp"/>
                            <text text="5." textSize="12sp" textColor="#555555" w="16dp"/>
                            <input id="name4" text="{{getFixedRoomCfg(4).name}}" textSize="12sp" w="110dp" singleLine="true"/>
                            <text text="特征:" textSize="11sp" textColor="#888888" marginLeft="4dp"/>
                            <input id="key4" text="{{getFixedRoomCfg(4).matchKey}}" textSize="11sp" w="*" singleLine="true"/>
                        </horizontal>
                        {/* 5号 */}
                        <horizontal gravity="center_vertical">
                            <checkbox id="chk5" checked="{{getFixedRoomCfg(5).enabled}}" w="32dp"/>
                            <text text="6." textSize="12sp" textColor="#555555" w="16dp"/>
                            <input id="name5" text="{{getFixedRoomCfg(5).name}}" textSize="12sp" w="110dp" singleLine="true"/>
                            <text text="特征:" textSize="11sp" textColor="#888888" marginLeft="4dp"/>
                            <input id="key5" text="{{getFixedRoomCfg(5).matchKey}}" textSize="11sp" w="*" singleLine="true"/>
                        </horizontal>
                    </vertical>
                </vertical>
            </card>

            {/* 二、检测间隔、开奖等新袋、粉丝团与压哨设置 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、检测间隔、留守等袋、粉丝团与压哨设置" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>

                    <horizontal gravity="center_vertical">
                        <text text="平时检测间隔：" textSize="12sp" w="95dp"/>
                        <input id="pollMinSec" inputType="number" text="{{storage.get('pollMinSec', '2')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="pollMaxSec" inputType="number" text="{{storage.get('pollMaxSec', '4')}}" w="40dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (快速读取)" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋时长：" textSize="12sp" w="115dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec', '12')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (福袋通常12秒后显示，检测到提前结束)" textSize="11sp" textColor="#008800"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="开奖后留守阈值：" textSize="12sp" w="115dp"/>
                        <input id="stayThresholdSec" inputType="number" text="{{storage.get('stayThresholdSec', '210')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (其他房在此秒数内立即切走，否则等新袋)" textSize="11sp" textColor="#0055AA"/>
                    </horizontal>

                    <horizontal gravity="center_vertical">
                        <text text="新福袋等待时长：" textSize="12sp" w="115dp"/>
                        <input id="postDrawWaitSec" inputType="number" text="{{storage.get('postDrawWaitSec', '15')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 (强刷后等待主播上架新福袋)" textSize="11sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="postDrawForceSwipeToggle" text="开奖后原地强刷一次 (上下滑重回本房，解决新福袋不显示bug)" checked="{{storage.get('postDrawForceSwipe', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="filterCouponToggle" text="绝对排除左上角“优惠券/领券/红包”图标 (只抢真正的福袋)" checked="{{storage.get('filterCoupon', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="recheckNoBagRoomsToggle" text="空档期自动重扫未检出福袋的房间 (防止初次进房延迟漏检)" checked="{{storage.get('recheckNoBagRooms', true)}}" textSize="12sp" margin="0 2"/>

                    <horizontal gravity="center_vertical">
                        <text text="压哨报名区间：" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec', '45')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒 至 " textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec', '60')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="秒随机压哨" textSize="12sp" textColor="#666666"/>
                    </horizontal>

                    <Switch id="autoJoinFanClubToggle" text="允许自动点击“加入粉丝团/购物粉丝团”(可能扣1抖币)" checked="{{storage.get('autoJoinFanClub', false)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="onlyTargetPrizeToggle" text="开启奖品过滤 (点开福袋检测是否含鱼竿等目标词)" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp" margin="0 2"/>
                    <horizontal gravity="center_vertical">
                        <text text="奖品必含词：" textSize="12sp" w="85dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords', '钓竿,鱼竿,综合竿,台钓,手竿,鲤竿,鲫竿,竿,钓杆,鱼杆,综合杆,单杆')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除干扰词：" textSize="12sp" w="85dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords', '竿包,杆包,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>

                    <Switch id="colorIconDetectToggle" text="开启粉紫福袋图标辅助定位 (防背景海报遮挡倒计时)" checked="{{storage.get('colorIconDetect', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="reopenVerifyToggle" text="报名后再次点开福袋核实“任务已完成”(防假报名)" checked="{{storage.get('reopenVerify', true)}}" textSize="12sp" margin="0 2"/>
                    <Switch id="switchRoomToggle" text="开启多直播间智能轮巡 (探查各房时间，谁快抽守谁)" checked="{{storage.get('switchRoom', true)}}" textSize="12sp" margin="0 2"/>

                    <text text="直播间切换首选方式：" textSize="12sp" textColor="#0055AA" marginTop="4"/>
                    <radiogroup id="switchMethodGroup" orientation="vertical">
                        <radio id="methodCloseList" text="方式1：退出到关注“正在直播”列表进 (平滑翻找，不下拉刷新)" checked="{{storage.get('switchMethod', 'list') === 'list'}}" textSize="12sp"/>
                        <radio id="methodSwipeStream" text="方式2：直播间内直接上下滑 (顺畅按关注流顺序轮播)" checked="{{storage.get('switchMethod', 'list') === 'swipe'}}" textSize="12sp"/>
                    </radiogroup>

                    <text text="福袋结束后新福袋卡住不显示时 (刷新方式)：" textSize="12sp" textColor="#444444" marginTop="4"/>
                    <radiogroup id="stuckRefreshGroup" orientation="vertical">
                        <radio id="stuckSwipe" text="刷新A：上下滑一下再滑回来 (速度快)" checked="{{storage.get('stuckRefreshMethod', 'swipe') === 'swipe'}}" textSize="12sp"/>
                        <radio id="stuckReenter" text="刷新B：退回关注列表重新点击进入" checked="{{storage.get('stuckRefreshMethod', 'swipe') === 'reenter'}}" textSize="12sp"/>
                    </radiogroup>

                    <horizontal gravity="center_vertical">
                        <text text="连续无福袋超时：" textSize="12sp"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin', '15')}}" w="45dp" textSize="12sp" gravity="center"/>
                        <text text="分退回桌面" textSize="12sp"/>
                    </horizontal>
                </vertical>
            </card>

            {/* 三、拟人点赞与数据统计 */}
            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、拟人连击点赞与数据统计" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="randomLikeToggle" text="等待期间拟人连击点赞 (组内微抖动，组间大跨度换位)" checked="{{storage.get('randomLike', true)}}" textSize="12sp"/>
                    <Switch id="autoHomeToggle" text="全部下播或超时自动退回桌面息屏" checked="{{storage.get('autoHome', true)}}" textSize="12sp"/>

                    <text id="statText" text="累计真实参与：0 次 | 累计中奖：0 次" textSize="13sp" textColor="#0066CC" marginTop="4"/>
                    <text id="logText" text="最近状态：等待启动..." textSize="11sp" textColor="#666666" marginTop="2"/>
                    <button id="resetStatBtn" text="清零统计与跳过缓存" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                </vertical>
            </card>

            <horizontal marginTop="6">
                <button id="startBtn" text="保存并启动脚本" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
                <button id="stopBtn" text="停止运行" w="105dp" h="46dp" textSize="14sp" marginLeft="8"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局状态与生命周期安全管理 ====================
let workThread = null;
let floatWindow = null;
let ocrEngine = null;
let tempSkipBlacklist = {};

let lastBurstBaseX = -1;
let lastBurstBaseY = -1;
let lastBurstZoneIdx = -1;
let lastBurstTimeAt = 0;

function writeLog(msg) {
    let t = new Date().toTimeString().slice(0, 8);
    let full = "[" + t + "] " + msg;
    log(full);
    ui.run(() => {
        if (ui.logText) ui.logText.setText("最近状态：" + msg);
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
    toast("已恢复带品牌前缀的预设店铺词");
});

ui.resetStatBtn.on("click", () => {
    storage.put("joinCount", 0);
    storage.put("winCount", 0);
    tempSkipBlacklist = {};
    refreshStatUI();
    writeLog("统计数据已清零");
    toast("统计与临时缓存已清零");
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

    let pWait = parseInt(ui.postDrawWaitSec.text().trim()) || 22;
    storage.put("postDrawWaitSec", Math.max(10, Math.min(60, pWait)));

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
    storage.put("switchMethod", ui.methodSwipeStream.isChecked() ? "swipe" : "list");
    storage.put("stuckRefreshMethod", ui.stuckReenter.isChecked() ? "reenter" : "swipe");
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
            sleep(1500);

            writeLog("ide v3.0 启动成功，开始巡查...");
            runPatrolEngine();
        } catch (err) {
            writeLog("异常中止: " + err);
        } finally {
            cleanupResources();
            writeLog("脚本引擎已安全退出");
        }
    });
});

// ==================== 3. 紧凑型右侧悬浮窗 ====================

function initCompactRightFloaty() {
    floatWindow = floaty.rawWindow(
        <frame id="fwRoot" bg="#CC000000" padding="5 4" cornerRadius="5dp">
            <vertical w="140dp" margin="0" padding="0">
                <horizontal gravity="center_vertical" margin="0" padding="0">
                    <text text="当前:" textColor="#BBBBBB" textSize="9.5sp" includeFontPadding="false"/>
                    <text id="fwCurName" text="识别中..." textColor="#00FF7F" textSize="10sp" textStyle="bold" maxLines="1" ellipsize="end" marginLeft="2dp" includeFontPadding="false"/>
                </horizontal>
                <view bg="#44FFFFFF" h="1px" w="*" margin="0 2dp"/>

                {/* 独立零间距槽位 0~7 */}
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
            } else if (r.waitingNewBagUntil && r.waitingNewBagUntil > now) {
                let wRem = Math.round((r.waitingNewBagUntil - now) / 1000);
                statusSecondLine = "   开奖等新袋(" + wRem + "s)";
            } else if (r.currentBagEndAt > now) {
                let rem = Math.max(0, Math.round((r.currentBagEndAt - now) / 1000));
                let mm = Math.floor(rem / 60);
                let ss = rem % 60;
                let fmt = (mm < 10 ? "0" + mm : mm) + ":" + (ss < 10 ? "0" + ss : ss);

                if (r.isJoined) {
                    statusSecondLine = "   " + fmt + " (已报名锁房)";
                } else if (r.isFanClubBlocked) {
                    statusSecondLine = "   " + fmt + " (需加团跳过)";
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
                itemViews[idx].setVisibility(0);
            } else {
                itemViews[idx].setText("");
                itemViews[idx].setVisibility(8);
            }
        }
    });
}

// ==================== 4. OCR 引擎与拟人点赞 ====================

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
    let maxOff = customMaxOffset || 8;
    let ox = random(-maxOff, maxOff);
    let oy = random(-maxOff, maxOff);
    let duration = random(55, 115);
    press(Math.floor(x + ox), Math.floor(y + oy), duration);
}

function humanBurstLike() {
    if (!storage.get("randomLike", true)) return;
    if (Date.now() - lastBurstTimeAt < 10000) return;
    if (random(1, 100) > 45) return;

    lastBurstTimeAt = Date.now();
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
    sleep(random(800, 1500));
}

// ==================== 5. 关注列表安全检测与防刷新平滑滚动 ====================


// ==================== 券/红包黑名单与误触禁区机制 ====================
function isCouponOrActivityTag(txt) {
    if (!txt) return false;
    let s = String(txt).replace(/\s+/g, "");
    if (s.indexOf("福袋") !== -1) return false;
    let kws = ["券", "优惠券", "领券", "消费券", "红包", "满减", "折扣", "补贴", "立减", "购物金", "抢券", "元券", "翻卡", "去使用", "开宝箱", "首单"];
    for (let i = 0; i < kws.length; i++) {
        if (s.indexOf(kws[i]) !== -1) return true;
    }
    return false;
}

function isPointInForbiddenCouponZone(x, zones) {
    if (!zones || zones.length === 0) return false;
    for (let i = 0; i < zones.length; i++) {
        if (x >= zones[i].minX && x <= zones[i].maxX) return true;
    }
    return false;
}

function dismissUnexpectedPopups(W, H) {
    let shareNode = textContains("分享给").findOne(100) || textContains("投诉举报").findOne(100) || textContains("分享页面").findOne(100);
    if (shareNode) {
        writeLog("检测到意外分享菜单，自动关闭");
        back();
        sleep(1000);
        return true;
    }

    // 自动检测并关闭意外弹出的优惠券/满减券/红包弹窗 (避免挡住福袋)
    let couponNode = textContains("优惠券").findOne(80) || textContains("开心收下").findOne(80) || textContains("去使用").findOne(80) || textContains("满减券").findOne(80);
    if (couponNode) {
        writeLog("检测到优惠券/活动弹窗，立即关闭！");
        let closeBtn = descContains("关闭").findOne(80) || textContains("关闭").findOne(80);
        if (closeBtn) {
            safeClick(closeBtn.bounds().centerX(), closeBtn.bounds().centerY(), 6);
        } else {
            // 点击顶部偏中空白处关闭半屏优惠券
            safeClick(Math.floor(W * 0.5), Math.floor(H * 0.22), 10);
        }
        sleep(800);
        return true;
    }
    return false;
}

function isOnLiveListPage(W, H) {
    dismissUnexpectedPopups(W, H);
    if (textContains("正在直播").findOne(220) ||
        textContains("暂时没有更多了").findOne(150) ||
        textContains("直播中").findOne(180) ||
        descContains("直播中").findOne(180)) {
        return true;
    }
    let topCenter = recognizeRegion(Math.floor(W * 0.20), Math.floor(H * 0.04), Math.floor(W * 0.60), Math.floor(H * 0.12));
    for (let i = 0; i < topCenter.length; i++) {
        let t = topCenter[i].text;
        if (t.indexOf("正在直") !== -1 || t.indexOf("直播中") !== -1 || t.indexOf("直播") !== -1) {
            return true;
        }
    }
    return false;
}

function isLiveListAtBottom(W, H) {
    if (textContains("暂时没有更多了").findOne(180) || descContains("暂时没有更多了").findOne(150)) {
        return true;
    }
    let botRes = recognizeRegion(Math.floor(W * 0.20), Math.floor(H * 0.85), Math.floor(W * 0.60), Math.floor(H * 0.13));
    for (let i = 0; i < botRes.length; i++) {
        let t = botRes[i].text;
        if (t.indexOf("没有更多") !== -1 || t.indexOf("暂时没有") !== -1 || t.indexOf("没有更") !== -1) {
            return true;
        }
    }
    return false;
}

function safelyCheckAndResetListToTop(W, H) {
    let topNode = textContains("直播中").boundsInside(0, Math.floor(H * 0.05), Math.floor(W * 0.45), Math.floor(H * 0.18)).findOne(150) ||
                  descContains("直播中").boundsInside(0, Math.floor(H * 0.05), Math.floor(W * 0.45), Math.floor(H * 0.18)).findOne(150);
    if (topNode) {
        return; // 已经在最顶部，零动作，绝不触发刷新！
    }

    let headerRes = recognizeRegion(0, Math.floor(H * 0.06), Math.floor(W * 0.45), Math.floor(H * 0.11));
    for (let i = 0; i < headerRes.length; i++) {
        let t = headerRes[i].text;
        if (t.indexOf("直播中") !== -1 || t.indexOf("直播") !== -1 || t.indexOf("正在") !== -1) {
            return;
        }
    }

    writeLog("平缓回滚到列表最顶端...");
    for (let step = 0; step < 4; step++) {
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.45), Math.floor(W * 0.5), Math.floor(H * 0.78), random(450, 600));
        sleep(random(700, 950));

        let checkRes = recognizeRegion(0, Math.floor(H * 0.06), Math.floor(W * 0.45), Math.floor(H * 0.11));
        for (let i = 0; i < checkRes.length; i++) {
            if (checkRes[i].text.indexOf("直播中") !== -1 || checkRes[i].text.indexOf("直播") !== -1) {
                sleep(400);
                return;
            }
        }
    }
    sleep(500);
}

function safeExitRoomToLiveList(W, H) {
    if (isOnLiveListPage(W, H)) {
        return true;
    }
    safeClick(Math.floor(W * 0.943), Math.floor(H * 0.067), 5);
    sleep(random(1300, 1800));

    if (!isOnLiveListPage(W, H)) {
        back();
        sleep(random(1300, 1800));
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

    // 汉鼎官方 vs 汉鼎户外 严格互斥防御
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
        lastInspectAttemptAt: 0,
        waitingNewBagUntil: 0,
        isJoined: false,
        isBadPrize: false,
        isFanClubBlocked: false,
        lastWinBagId: "",
        lastEnterAt: 0,
        lastCheckedAt: 0,
        noBagPolls: 0,
        wrongRoomStrikes: 0,
        failEnterCount: 0,
        isLive: true,
        bagState: "UNCHECKED", // "UNCHECKED", "HAVE_BAG", "NO_BAG"
        recheckCount: 0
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
    if (!brandKey) return;
    let min = minutes || 15;
    tempSkipBlacklist[brandKey] = Date.now() + min * 60 * 1000;
    writeLog("临时跳过品牌: " + brandKey + " (" + min + "分钟)");
}

function isInTempBlacklist(textStr) {
    let now = Date.now();
    for (let k in tempSkipBlacklist) {
        if (tempSkipBlacklist[k] > now) {
            if (textStr.indexOf(k) !== -1) return true;
        } else {
            delete tempSkipBlacklist[k];
        }
    }
    return false;
}

function sniffCurrentRoom(W, H, activeRooms) {
    if (textContains("正在直播").findOne(120) || textContains("暂时没有更多了").findOne(100)) {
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

// ==================== 6. 主调度引擎 (支持开奖后留守等新袋) ====================

function runPatrolEngine() {
    let W = device.width;
    let H = device.height;
    let isDynamicMode = (storage.get("patrolMode", "fixed") === "dynamic");
    let targetMaxN = isDynamicMode ? storage.get("dynamicMaxN", 6) : 6;
    let enterWaitSec = storage.get("enterWaitSec", 15);
    let postDrawWaitSec = storage.get("postDrawWaitSec", 22);
    let activeRooms = initActiveRoomsByMode();
    let curIdx = 0;
    let curSniffedTitle = activeRooms.length > 0 ? activeRooms[0].name : "待探测";

    const SWITCH_COOLDOWN_MS = 8000;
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

        // 0. 若当前处于“正在直播”关注列表页，选房进入
        if (isOnLiveListPage(W, H)) {
            if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms)) {
                updateRightSideFloaty("正在直播列表", activeRooms, "搜寻新房(" + activeRooms.length + "/" + targetMaxN + ")");
                if (enterUnexploredRoomFromList(activeRooms, W, H)) {
                    waitRoomReadyPatiently("新进直播间", activeRooms, W, H, enterWaitSec);
                } else {
                    sleep(2000);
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
                    sleep(2000);
                }
            }
            continue;
        }

        // 1. 实时读取店名
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.isListPage) {
            continue;
        }
        if (sniff.rawCleanTitle) {
            curSniffedTitle = sniff.displayTitle;
        }

        // 2. 校准房间
        if (sniff.matchedIdx === -1) {
            if (isDynamicMode) {
                if (activeRooms.length < targetMaxN) {
                    updateRightSideFloaty(curSniffedTitle, activeRooms, "探测福袋(" + enterWaitSec + "s)");
                    let probeRes = probeNewRoomForTargetPrize(W, H, sniff, activeRooms, enterWaitSec);
                    if (probeRes.addedIdx !== -1) {
                        lastFoundBagGlobalAt = Date.now();
                        curIdx = probeRes.addedIdx;
                        activeRooms[curIdx].lastEnterAt = Date.now();
                        activeRooms[curIdx].lastCheckedAt = Date.now();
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
                        writeLog("非指定房间[" + sniff.rawCleanTitle + "]，重选房间");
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

        // 3. 清理开奖结果弹窗并执行【开奖后智能分流与强刷刷新】
        let popRes = checkAndClearResultPopup(W, H, curRoom);
        if (popRes === "CLOSED_RESULT" || popRes === "WIN") {
            updateRightSideFloaty(curSniffedTitle, activeRooms, "开奖已清理");
            resetRoomBagState(curRoom);
            curRoom.lastCheckedAt = Date.now();

            // 核心智能决断：比对队列中其他房间是否有更近/更紧急的福袋
            let bestOther = findSoonerRoomExcludingCurrent(activeRooms, curIdx);
            let stayThreshold = storage.get("stayThresholdSec", 210); // 默认 3.5 分钟 (210秒)

            if (bestOther && bestOther.remSec <= stayThreshold && bestOther.remSec > 20) {
                writeLog("⚡ 开奖比对：发现其他房间[" + bestOther.room.name + "]仅剩 " + bestOther.remSec + "s 开奖(快于5分钟新袋)，立即切房！");
                updateRightSideFloaty(curSniffedTitle, activeRooms, "转战:" + bestOther.room.name);
                if (switchRoomDispatcher(bestOther.room, activeRooms, W, H)) {
                    curIdx = bestOther.idx;
                    lastSwitchAt = Date.now();
                    activeRooms[curIdx].lastEnterAt = Date.now();
                    waitRoomReadyPatiently(activeRooms[curIdx].name, activeRooms, W, H, enterWaitSec);
                }
                continue;
            } else {
                // 其他房间均在 3.5 分钟以上或无福袋：留在本房间等新福袋！
                writeLog("[" + curRoom.name + "] 其他房间无更近福袋，留守本房新福袋最具价值！");
                if (storage.get("postDrawForceSwipe", true)) {
                    writeLog("[" + curRoom.name + "] 执行上下滑强刷一次，彻底解决新福袋不显示Bug...");
                    updateRightSideFloaty(curSniffedTitle, activeRooms, "上下滑强刷新袋");
                    forceRefreshStreamBySwipe(W, H);
                }
                let postWait = storage.get("postDrawWaitSec", 15);
                let newBag = waitRoomReadyPatiently(curRoom.name, activeRooms, W, H, postWait);
                if (newBag) {
                    writeLog("[" + curRoom.name + "] 新福袋成功上架！");
                    lastFoundBagGlobalAt = Date.now();
                } else {
                    writeLog("[" + curRoom.name + "] 强刷等待 " + postWait + "s 未见新袋，标记暂无，转去巡查");
                    curRoom.bagState = "NO_BAG";
                    curRoom.lastCheckedAt = Date.now();
                }
                continue;
            }
        }

        // 4. 检测是否下播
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

        // 5. 扫描左上角福袋（节点 + 宽松OCR + 粉紫图标找色）
        updateRightSideFloaty(curSniffedTitle, activeRooms, "检测福袋中");
        let topBag = findTopLeftFudai(W, H);

        if (topBag) {
            lastFoundBagGlobalAt = Date.now();
            curRoom.noBagPolls = 0;
            curRoom.lastCheckedAt = Date.now();
            curRoom.waitingNewBagUntil = 0; // 新福袋已出现，解除等新袋状态！
            curRoom.bagState = "HAVE_BAG";

            if (topBag.remainSec > 3) {
                curRoom.currentBagEndAt = Date.now() + topBag.remainSec * 1000;
            }

            if (curRoom.currentBagEndAt > 0 && Date.now() > curRoom.currentBagEndAt + 5000) {
                resetRoomBagState(curRoom);
                curRoom.waitingNewBagUntil = Date.now() + postDrawWaitSec * 1000;
            }

            let curBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
            let remSecNow = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 999;
            let inLastMinuteWindow = (!curRoom.isJoined && !curRoom.isBadPrize && !curRoom.isFanClubBlocked && remSecNow <= curRoom.targetJoinSec && remSecNow > 2);

            // 防反复开窗：初次探查需有 15 秒间隔保护，避免每隔 2 秒重复点击
            let hasInspectedRecently = (Date.now() - (curRoom.lastInspectAttemptAt || 0) < 15000);
            let needOpenInspect = (!hasInspectedRecently && curRoom.inspectedBagId !== curBagId);

            if (needOpenInspect || inLastMinuteWindow) {
                updateRightSideFloaty(curSniffedTitle, activeRooms, inLastMinuteWindow ? "压哨报名中" : "点开查奖品");
                safeClick(topBag.x, topBag.y, 6);
                curRoom.lastInspectAttemptAt = Date.now();

                // 核心修复：必须等待弹窗完全展开滑出，绝不能0等待读空屏！
                sleep(random(750, 950));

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
                    curRoom.bagState = "NO_BAG";
                }
                updateRightSideFloaty(curSniffedTitle, activeRooms, "未见福袋(" + curRoom.noBagPolls + "/3)");
            }
        }

        // 6. 调度决策：压哨锁房 / 开奖留守等新袋 / 立即探查未知房间 / 优先快开奖 / 卡福袋刷新
        let now = Date.now();
        let remSec = curRoom.currentBagEndAt > now ? Math.round((curRoom.currentBagEndAt - now) / 1000) : 0;
        let switchEnabled = storage.get("switchRoom", true);

        // 6.1 已完成报名或进入最后待压哨区间（剩余 < 75s）：原地锁房！
        if (curRoom.isLive && !curRoom.isBadPrize && !curRoom.isFanClubBlocked && remSec > 0 && (curRoom.isJoined || remSec <= curRoom.targetJoinSec + 20)) {
            humanBurstLike();
            let pollMin = storage.get("pollMinSec", 2) * 1000;
            let pollMax = storage.get("pollMaxSec", 4) * 1000;
            let waitMs = random(pollMin, pollMax);
            let modeStr = curRoom.isJoined ? ("已报锁房:" + remSec + "s") : ("待压哨:" + remSec + "s");
            updateRightSideFloaty(curSniffedTitle, activeRooms, modeStr);
            sleep(waitMs);
            continue;
        }

        // 6.2 核心升级：开奖后留守等新袋机制（其他房间无紧急压哨时，坚决不切走！）
        let hasUrgentOtherRoom = hasUrgentRoomInQueue(activeRooms, curIdx);
        if (curRoom.waitingNewBagUntil && curRoom.waitingNewBagUntil > now) {
            if (!hasUrgentOtherRoom) {
                let waitSecLeft = Math.max(1, Math.round((curRoom.waitingNewBagUntil - now) / 1000));
                updateRightSideFloaty(curSniffedTitle, activeRooms, "开奖留守等新袋(" + waitSecLeft + "s)");
                sleep(random(1800, 2600));
                continue; // 原地留守，等待主播上架新福袋！
            } else {
                writeLog("其他房间即将开奖，提前结束留守，紧急切房！");
                curRoom.waitingNewBagUntil = 0;
            }
        }

        // 6.3 模式B下非目标/无福袋移出
        if (isDynamicMode && (curRoom.isBadPrize || curRoom.isFanClubBlocked || curRoom.noBagPolls >= 3)) {
            writeLog("移出跳过房: " + curRoom.name);
            addTempBlacklist(curRoom.name, 15);
            activeRooms.splice(curIdx, 1);
            curIdx = 0;
            moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, -1, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.4 模式B时间充裕凑满N个
        if (isDynamicMode && switchEnabled && activeRooms.length < targetMaxN && remSec > 85 && !hasUrgentRoomInQueue(activeRooms)) {
            writeLog("时间充裕(" + remSec + "s)，搜寻凑满 " + targetMaxN + " 个");
            discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec);
            lastSwitchAt = Date.now();
            continue;
        }

        // 6.5 多房间智能轮巡决策
        let stuckNoBag = (curRoom.noBagPolls >= 3);
        let bestPick = (switchEnabled && activeRooms.length > 1) ? pickBestRoomByCountdown(activeRooms, curIdx) : { idx: -1, reason: "" };
        let cooldownOk = (now - lastSwitchAt >= SWITCH_COOLDOWN_MS);

        let shouldSwitchNow = false;
        if (bestPick.idx !== -1) {
            if (bestPick.reason === "UNCHECKED" && (remSec > curRoom.targetJoinSec + 25 || stuckNoBag || curRoom.isBadPrize || curRoom.isFanClubBlocked)) {
                shouldSwitchNow = true;
            } else if (bestPick.reason === "URGENT_SOONER") {
                shouldSwitchNow = true; // 即将开奖紧急优先
            } else if (curRoom.isBadPrize || curRoom.isFanClubBlocked || stuckNoBag) {
                shouldSwitchNow = true;
            } else if (bestPick.reason === "SOONER" && cooldownOk) {
                // 只有当前房间的新福袋已经探明时间，或者确实无福袋时，才切往常规更早开奖的房间
                if (remSec > 0 || (curRoom.noBagPolls >= 2 && (!curRoom.waitingNewBagUntil || curRoom.waitingNewBagUntil <= now))) {
                    shouldSwitchNow = true;
                }
            } else if (bestPick.reason === "RECHECK_NO_BAG" && remSec > curRoom.targetJoinSec + 35 && cooldownOk) {
                shouldSwitchNow = true;
            } else if (bestPick.reason === "REPROBE" && remSec > curRoom.targetJoinSec + 35 && cooldownOk) {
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
                continue;
            }
        } else if (stuckNoBag && (!curRoom.waitingNewBagUntil || curRoom.waitingNewBagUntil <= now)) {
            // 单房间卡福袋刷新
            curRoom.noBagPolls = 0;
            let stuckMethod = storage.get("stuckRefreshMethod", "swipe");
            writeLog(curRoom.name + " 新福袋未见，执行[" + (stuckMethod === "swipe" ? "上下滑" : "点X重进") + "]刷新");
            updateRightSideFloaty(curSniffedTitle, activeRooms, "刷新卡福袋挂件");
            refreshStuckBagInRoom(curRoom, activeRooms, W, H, enterWaitSec);
            continue;
        }

        // 7. 连击点赞
        humanBurstLike();

        // 8. 正常检测间隔
        let pMinMs = storage.get("pollMinSec", 2) * 1000;
        let pMaxMs = storage.get("pollMaxSec", 4) * 1000;
        let pollMs = random(pMinMs, pMaxMs);
        let stText = remSec > 0 ? ("正常监控(" + remSec + "s)") : "等待新福袋";
        updateRightSideFloaty(curSniffedTitle, activeRooms, stText);
        sleep(pollMs);
    }
}

// ==================== 7. 进房等待与卡福袋刷新 ====================

function waitRoomReadyPatiently(titleStr, activeRooms, W, H, maxWaitSec) {
    let waitTotal = maxWaitSec || storage.get("enterWaitSec", 12);
    let start = Date.now();
    let displayTitle = titleStr || "识别中..";

    while ((Date.now() - start) < waitTotal * 1000) {
        waitIfPaused();
        // 进房实时提取左上角真实店名并刷新悬浮窗
        let sniff = sniffCurrentRoom(W, H, activeRooms);
        if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2) {
            displayTitle = sniff.displayTitle;
        }

        let elapsed = Math.round((Date.now() - start) / 1000);
        let remain = Math.max(0, waitTotal - elapsed);
        updateRightSideFloaty(displayTitle, activeRooms, "进房等袋(" + remain + "s)");

        let bag = findTopLeftFudai(W, H);
        if (bag && (bag.remainSec > 3 || bag.tag === "粉紫图标" || (bag.tag && bag.tag.indexOf("OCR") !== -1))) {
            writeLog("[" + displayTitle + "] 进房第 " + elapsed + " 秒提前探明福袋(" + (bag.tag || "图标") + ")!");
            return bag;
        }
        sleep(1000);
    }
    return null;
}

function refreshStuckBagInRoom(curRoom, activeRooms, W, H, enterWaitSec) {
    let stuckMethod = storage.get("stuckRefreshMethod", "swipe");
    if (stuckMethod === "reenter") {
        switchByCloseToLiveList(curRoom, activeRooms, W, H);
        curRoom.lastEnterAt = Date.now();
        waitRoomReadyPatiently(curRoom.name, activeRooms, W, H, enterWaitSec);
        return;
    }

    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    swipe(sx, Math.floor(H * 0.76), ex, Math.floor(H * 0.20), random(350, 480));
    sleep(random(2500, 3500));
    swipe(ex, Math.floor(H * 0.22), sx, Math.floor(H * 0.78), random(350, 480));
    sleep(random(1400, 2000));

    let sniff = sniffCurrentRoom(W, H, activeRooms);
    if (sniff.rawCleanTitle && sniff.rawCleanTitle.length >= 2 && !isStrictRoomMatch(sniff.rawCleanTitle, curRoom)) {
        writeLog("上下滑后位置偏移，从关注列表精准重进: " + curRoom.name);
        switchByCloseToLiveList(curRoom, activeRooms, W, H);
    }

    waitRoomReadyPatiently(curRoom.name, activeRooms, W, H, enterWaitSec);
}

// ==================== 8. 三重混合福袋识别 ====================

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

    let forbiddenCouponZones = [];
    let filterCoupon = storage.get("filterCoupon", true);

    // 1. 无障碍节点寻找 (优先排查是否有券节点)
    let fullLineReg = /.*(\d{1,2})\s*[:：]\s*(\d{2}).*/;
    let timeNode = descMatches(fullLineReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(120) ||
                   textMatches(fullLineReg).boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(120);
    
    if (timeNode) {
        let b = timeNode.bounds();
        let txt = (timeNode.desc() || timeNode.text() || "").trim();
        if (filterCoupon && isCouponOrActivityTag(txt)) {
            forbiddenCouponZones.push({ minX: b.left - 15, maxX: b.right + 15 });
        } else {
            let sec = parseFlexibleCountdownSec(txt);
            if (sec > 3) {
                return { x: b.centerX(), y: b.centerY() - 18, remainSec: sec, tag: "节点时间" };
            }
        }
    }

    let kwNode = descContains("福袋").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(80) ||
                 descContains("待参与").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(80) ||
                 descContains("已参与").boundsInside(roiL, roiT, roiW, roiT + roiH).findOne(80);
    if (kwNode) {
        let b = kwNode.bounds();
        let txt = (kwNode.desc() || kwNode.text() || "").trim();
        if (filterCoupon && isCouponOrActivityTag(txt)) {
            forbiddenCouponZones.push({ minX: b.left - 15, maxX: b.right + 15 });
        } else if (!isPointInForbiddenCouponZone(b.centerX(), forbiddenCouponZones)) {
            return { x: b.centerX(), y: b.centerY() - 15, remainSec: 0, tag: "节点文字" };
        }
    }

    // 2. 分块宽视野 OCR 扫描 (同步提取券区与福袋区)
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
            let absCenterX = item.bounds.centerX() + box.left;
            let absCenterY = item.bounds.centerY() + bandTop;

            if (filterCoupon && isCouponOrActivityTag(t)) {
                // 标记为券禁点区
                forbiddenCouponZones.push({
                    minX: item.bounds.left + box.left - 15,
                    maxX: item.bounds.right + box.left + 15
                });
                continue;
            }

            if (isPointInForbiddenCouponZone(absCenterX, forbiddenCouponZones)) {
                continue;
            }

            let sec = parseFlexibleCountdownSec(t);
            if (sec > 3) {
                return {
                    x: absCenterX,
                    y: absCenterY - 18,
                    remainSec: sec,
                    tag: "OCR:" + sec + "s"
                };
            }
            if (t.indexOf("待参") !== -1 || t.indexOf("已参") !== -1 || (t.indexOf("参与") !== -1 && t.indexOf("券") === -1) || t.indexOf("福袋") !== -1) {
                if (!statusFallback) {
                    statusFallback = {
                        x: absCenterX,
                        y: absCenterY - 18,
                        remainSec: 0,
                        tag: "OCR:" + t
                    };
                }
            }
        }
    }

    if (statusFallback && !isPointInForbiddenCouponZone(statusFallback.x, forbiddenCouponZones)) {
        return statusFallback;
    }

    // 3. 粉紫色福袋图标找色 (跳过落入券禁区的坐标)
    let colorIcon = findFudaiIconByColor(W, H);
    if (colorIcon && !isPointInForbiddenCouponZone(colorIcon.x, forbiddenCouponZones)) {
        return colorIcon;
    }

    return null;
}

// ==================== 9. 关注列表安全找房 ====================

function switchByCloseToLiveList(targetRoom, activeRooms, W, H) {
    if (!safeExitRoomToLiveList(W, H)) {
        return false;
    }

    safelyCheckAndResetListToTop(W, H);

    for (let page = 0; page < 7; page++) {
        dismissUnexpectedPopups(W, H);

        setFloatyVisible(false);
        let listTop = Math.floor(H * 0.11);
        let listHeight = Math.floor(H * 0.85);
        let res = recognizeRegion(0, listTop, W, listHeight);
        setFloatyVisible(true);

        for (let i = 0; i < res.length; i++) {
            let item = res[i];
            if (isStrictRoomMatch(item.text, targetRoom)) {
                let tx = item.bounds.centerX();
                let ty = item.bounds.centerY() + listTop - 110;
                writeLog("列表第" + (page + 1) + "屏锁定: " + targetRoom.name);
                safeClick(tx, ty, 8);
                sleep(random(1600, 2300));

                if (!isOnLiveListPage(W, H)) {
                    targetRoom.failEnterCount = 0;
                    targetRoom.wrongRoomStrikes = 0;
                    targetRoom.isLive = true;
                    return true;
                }
            }
        }

        if (isLiveListAtBottom(W, H)) {
            writeLog("已滑到列表最底部，未见: " + targetRoom.name);
            break;
        }

        writeLog("平缓步进翻找[" + targetRoom.name + "] (第" + (page + 1) + "屏)...");
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.36), random(600, 750));
        sleep(random(1300, 1800));
    }

    targetRoom.failEnterCount = (targetRoom.failEnterCount || 0) + 1;
    targetRoom.lastCheckedAt = Date.now();
    if (targetRoom.failEnterCount >= 2) {
        targetRoom.isLive = false;
        writeLog(targetRoom.name + " 连续2轮未见，标记下播");
    }
    return false;
}

function switchBySwipeUpDown(targetRoom, activeRooms, W, H) {
    let maxSwipes = 6;
    for (let step = 1; step <= maxSwipes; step++) {
        let sx = Math.floor(W * 0.5) + random(-30, 30);
        let ex = Math.floor(W * 0.5) + random(-30, 30);
        swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.22), random(350, 480));
        sleep(random(2000, 2800));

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
        writeLog("直播间内滑动未达目标，退回关注列表精准找房");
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
    if (!rawTitle || rawTitle.length < 2) return { addedIdx: -1 };

    for (let k = 0; k < activeRooms.length; k++) {
        if (isStrictRoomMatch(rawTitle, activeRooms[k])) return { addedIdx: k };
    }

    if (isInTempBlacklist(rawTitle)) {
        return { addedIdx: -1 };
    }

    let targetBag = waitRoomReadyPatiently(rawTitle, activeRooms, W, H, enterWaitSec);
    if (!targetBag) {
        addTempBlacklist(rawTitle, 15);
        return { addedIdx: -1 };
    }

    let tempObj = createRoomEntry(activeRooms.length, rawTitle, rawTitle.slice(0, 3) + "*");
    safeClick(targetBag.x, targetBag.y, 6);
    sleep(800);
    inspectAndJoinInsidePopup(W, H, tempObj);

    if (tempObj.isBadPrize || tempObj.isFanClubBlocked) {
        addTempBlacklist(rawTitle, 20);
        return { addedIdx: -1 };
    }

    activeRooms.push(tempObj);
    writeLog("✅ 模式B成功收纳: " + rawTitle + " (已录 " + activeRooms.length + " 个)");
    return { addedIdx: activeRooms.length - 1 };
}

function enterUnexploredRoomFromList(activeRooms, W, H) {
    if (!safeExitRoomToLiveList(W, H)) {
        return false;
    }

    safelyCheckAndResetListToTop(W, H);

    for (let page = 0; page < 5; page++) {
        dismissUnexpectedPopups(W, H);

        setFloatyVisible(false);
        let listTop = Math.floor(H * 0.11);
        let listHeight = Math.floor(H * 0.85);
        let res = recognizeRegion(0, listTop, W, listHeight);
        setFloatyVisible(true);

        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text.replace(/\s+/g, "");
            if (txt.length < 3 || txt.indexOf("正在直") !== -1 || txt.indexOf("直播中") !== -1 ||
                txt.indexOf("卖货") !== -1 || txt.indexOf("没有更多") !== -1) continue;
            let isShop = (txt.indexOf("店") !== -1 || txt.indexOf("旗舰") !== -1 || txt.indexOf("专卖") !== -1 ||
                          txt.indexOf("钓") !== -1 || txt.indexOf("渔") !== -1 || txt.indexOf("官方") !== -1 ||
                          txt.indexOf("汉鼎") !== -1 || txt.indexOf("沃鼎") !== -1 || txt.indexOf("光威") !== -1 ||
                          txt.indexOf("百川") !== -1 || txt.indexOf("美人鱼") !== -1);
            if (!isShop || isInTempBlacklist(txt)) continue;

            let inQueue = false;
            for (let k = 0; k < activeRooms.length; k++) {
                if (isStrictRoomMatch(txt, activeRooms[k])) { inQueue = true; break; }
            }
            if (inQueue) continue;

            let tx = res[i].bounds.centerX();
            let ty = res[i].bounds.centerY() + listTop - 110;
            writeLog("模式B进入候选店铺: " + txt.slice(0, 8));
            safeClick(tx, ty, 10);
            sleep(random(1600, 2300));
            return true;
        }

        if (isLiveListAtBottom(W, H)) {
            break;
        }

        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.36), random(600, 750));
        sleep(1500);
    }
    return false;
}

// ==================== 10. 弹窗内强化参与点击、粉丝团与奖品过滤 ====================

function isFanClubRequiredAndUnmet(resList, fullPopupText) {
    if (fullPopupText.indexOf("粉丝团") === -1) return false;

    if (fullPopupText.indexOf("一键发表评论") !== -1 ||
        fullPopupText.indexOf("发评论参与") !== -1 ||
        fullPopupText.indexOf("发表评论参与") !== -1 ||
        fullPopupText.indexOf("发表评论") !== -1 ||
        fullPopupText.indexOf("参与抽奖") !== -1 ||
        fullPopupText.indexOf("立即参与") !== -1 ||
        fullPopupText.indexOf("一键发评论") !== -1 ||
        fullPopupText.indexOf("一键参与") !== -1 ||
        fullPopupText.indexOf("任务已完成") !== -1 ||
        fullPopupText.indexOf("请勿离开") !== -1) {
        return false;
    }

    for (let i = 0; i < resList.length; i++) {
        let t = resList[i].text;
        if (t.indexOf("加入粉丝团") !== -1 || t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("去加入") !== -1) {
            return true;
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

/**
 * 核心参与点击与弹窗处理：
 * 采用“无障碍节点查找 + 全文OCR扫描”双保险，彻底解决60秒内没点参与的问题！
 */
function inspectAndJoinInsidePopup(W, H, curRoom) {
    let popTop = Math.floor(H * 0.45);
    let res = recognizeRegion(0, popTop, W, Math.floor(H * 0.52));
    if (!res || res.length === 0) return;

    curRoom.isBadPrize = false;
    curRoom.isFanClubBlocked = false;

    let fullPopupText = "";
    let prizeAreaText = "";

    for (let i = 0; i < res.length; i++) {
        let txt = res[i].text;
        let absY = res[i].bounds.centerY() + popTop;
        fullPopupText += txt + " ";

        if (absY >= H * 0.55 && absY <= H * 0.77) {
            prizeAreaText += txt + " ";
        }
        let m = txt.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
        if (m) {
            let sec = parseInt(m[1]) * 60 + parseInt(m[2]);
            if (sec > 0) curRoom.currentBagEndAt = Date.now() + sec * 1000;
        }
    }

    if (fullPopupText.indexOf("福袋") === -1 && fullPopupText.indexOf("后开奖") === -1 &&
        fullPopupText.indexOf("评论") === -1 && fullPopupText.indexOf("参与") === -1 &&
        fullPopupText.indexOf("任务已完成") === -1 && fullPopupText.indexOf("请勿离开") === -1 &&
        fullPopupText.indexOf("粉丝团") === -1) {
        return;
    }

    curRoom.inspectedBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
    curRoom.lastCheckedAt = Date.now();

    // 1. 已报名判定
    if (fullPopupText.indexOf("任务已完成") !== -1 || fullPopupText.indexOf("请勿离开直播间") !== -1 || fullPopupText.indexOf("失去抽奖资格") !== -1) {
        if (!curRoom.isJoined) {
            curRoom.isJoined = true;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
            writeLog("弹窗核实已报名 [" + curRoom.name + "]，统计+1");
        }
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    // 2. 粉丝团门槛判定
    let allowFanClub = storage.get("autoJoinFanClub", false);
    if (!allowFanClub && isFanClubRequiredAndUnmet(res, fullPopupText)) {
        curRoom.isFanClubBlocked = true;
        writeLog("需加入粉丝团(开关未开)，跳过[" + curRoom.name + "]");
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    // 3. 奖品过滤判定
    if (storage.get("onlyTargetPrize", true) && (fullPopupText.indexOf("福袋") !== -1 || fullPopupText.indexOf("参考价值") !== -1 || fullPopupText.indexOf("免费购") !== -1)) {
        if (!checkIsTargetPrize(prizeAreaText)) {
            curRoom.isBadPrize = true;
            writeLog("过滤非目标奖品 [" + prizeAreaText.trim().slice(0, 10) + "]");
            safeClick(W * 0.5, H * 0.25, 12);
            return;
        }
    }

    let remainSec = curRoom.currentBagEndAt > Date.now() ? Math.round((curRoom.currentBagEndAt - Date.now()) / 1000) : 0;
    if (remainSec > curRoom.targetJoinSec) {
        writeLog("已记录[" + curRoom.name + "] " + remainSec + "s (定于" + curRoom.targetJoinSec + "s压哨)，收起弹窗");
        safeClick(W * 0.5, H * 0.25, 12);
        return;
    }

    // 4. 允许加入粉丝团时的加团动作
    if (allowFanClub) {
        for (let i = 0; i < res.length; i++) {
            let t = res[i].text;
            let absY = res[i].bounds.centerY() + popTop;
            if (absY >= H * 0.74 && (t.indexOf("加入粉丝团") !== -1 || t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("去加入") !== -1)) {
                writeLog("自动点击[" + t + "]...");
                safeClick(res[i].bounds.centerX(), absY, 10);
                handlePossibleSecondaryPrompt(W, H, true);
                sleep(1200);
                res = recognizeRegion(0, popTop, W, Math.floor(H * 0.52));
                break;
            }
        }
    }

    // 5. 核心：压哨点击参与/发表评论（双保险匹配）
    writeLog("压哨时间到(" + remainSec + "s)，正在寻找参与/评论按钮...");
    let clickedSuccess = false;

    // 5.1 第一重保险：无障碍节点秒查
    let btnNode = textMatches(/.*(发表评论|发评论|参与福袋|参与抽奖|立即参与|一键发|一键参与|参与).*/).boundsInside(0, Math.floor(H * 0.65), W, H).findOne(200) ||
                  descMatches(/.*(发表评论|发评论|参与福袋|参与抽奖|立即参与|一键发|一键参与|参与).*/).boundsInside(0, Math.floor(H * 0.65), W, H).findOne(200);
    if (btnNode) {
        let nb = btnNode.bounds();
        let nText = btnNode.text() || btnNode.desc() || "参与按钮";
        writeLog("通过无障碍节点点击: " + nText);
        safeClick(nb.centerX(), nb.centerY(), 8);
        clickedSuccess = true;
    }

    // 5.2 第二重保险：OCR 全词库扫描底部按钮区 (Y: 72%~98% H)
    if (!clickedSuccess) {
        for (let i = 0; i < res.length; i++) {
            let txt = res[i].text;
            let absY = res[i].bounds.centerY() + popTop;
            let isJoinBtnText = (
                txt.indexOf("一键发表评论") !== -1 ||
                txt.indexOf("发评论参与") !== -1 ||
                txt.indexOf("发表评论参与") !== -1 ||
                txt.indexOf("发表评论") !== -1 ||
                txt.indexOf("一键发评论") !== -1 ||
                txt.indexOf("一键发") !== -1 ||
                txt.indexOf("一键参与") !== -1 ||
                txt.indexOf("去发表评论") !== -1 ||
                txt.indexOf("发评论") !== -1 ||
                txt.indexOf("参与福袋") !== -1 ||
                txt.indexOf("参与抽奖") !== -1 ||
                txt.indexOf("立即参与") !== -1 ||
                (absY >= H * 0.80 && txt.indexOf("参与") !== -1)
            );

            if (isJoinBtnText) {
                let btnX = res[i].bounds.centerX();
                let btnY = absY;
                writeLog("OCR定位成功，点击参与按钮: " + txt + " (Y:" + Math.round(btnY) + ")");
                safeClick(btnX, btnY, 10);
                clickedSuccess = true;
                break;
            }
        }
    }

    // 5.3 第三重兜底：若有底部主按钮区域但OCR字有轻微残缺，直接点击弹窗主操作区 (X:50%, Y:92%)
    if (!clickedSuccess && remainSec <= curRoom.targetJoinSec) {
        writeLog("执行压哨主按钮区域坐标兜底点击 (X:50%, Y:92.5%)");
        safeClick(Math.floor(W * 0.5), Math.floor(H * 0.925), 10);
        clickedSuccess = true;
    }

    if (clickedSuccess) {
        handlePossibleSecondaryPrompt(W, H, allowFanClub);

        if (storage.get("reopenVerify", true)) {
            sleep(1500);
            let bagAgain = findTopLeftFudai(W, H);
            if (bagAgain) {
                writeLog("二次开窗核验...");
                safeClick(bagAgain.x, bagAgain.y, 6);
                sleep(800);
                let verifyRes = recognizeRegion(0, Math.floor(H * 0.60), W, Math.floor(H * 0.38));
                let verifyText = verifyRes.map(r => r.text).join(" ");
                if (verifyText.indexOf("任务已完成") !== -1 || verifyText.indexOf("请勿离开直播间") !== -1 || verifyText.indexOf("等待开奖") !== -1) {
                    curRoom.isJoined = true;
                    storage.put("joinCount", storage.get("joinCount", 0) + 1);
                    writeLog("✅ 二次核验通过！已锁房等待开奖");
                } else {
                    writeLog("⚠️ 二次核验未见完成标记，已标记参与避免重复开窗");
                    curRoom.isJoined = true;
                }
                safeClick(W * 0.5, H * 0.25, 12);
            }
        } else {
            curRoom.isJoined = true;
            storage.put("joinCount", storage.get("joinCount", 0) + 1);
        }
        return;
    }

    // 未命中按钮，收起弹窗防遮挡
    safeClick(W * 0.5, H * 0.25, 12);
}

function handlePossibleSecondaryPrompt(W, H, allowFanClub) {
    let subRes = recognizeRegion(0, Math.floor(H * 0.45), W, Math.floor(H * 0.50));
    for (let i = 0; i < subRes.length; i++) {
        let t = subRes[i].text;
        let isCommonConfirm = (t.indexOf("同意并加入") !== -1 || t.indexOf("加入会员") !== -1 || t === "发送");
        let isFanClubConfirm = allowFanClub && (
            t.indexOf("加入粉丝团") !== -1 ||
            t.indexOf("加入购物粉丝团") !== -1 ||
            t.indexOf("确认加入") !== -1 ||
            t.indexOf("立即加入") !== -1 ||
            t.indexOf("免费加入") !== -1 ||
            t.indexOf("1钻") !== -1 ||
            t.indexOf("1抖币") !== -1 ||
            t.indexOf("确认支付") !== -1
        );

        if (isCommonConfirm || isFanClubConfirm) {
            let bx = subRes[i].bounds.centerX();
            let by = subRes[i].bounds.centerY() + Math.floor(H * 0.45);
            writeLog("点击二级确认按钮: " + t);
            safeClick(bx, by, 8);
            break;
        }
    }
}

function hasUrgentRoomInQueue(activeRooms, curIdx) {
    let now = Date.now();
    for (let i = 0; i < activeRooms.length; i++) {
        if (i === curIdx) continue;
        let r = activeRooms[i];
        if (!r.isLive || r.isBadPrize || r.isFanClubBlocked) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            // 剩余 18 ~ 85 秒即视为紧急需立刻守候
            if (rem > 18 && rem <= r.targetJoinSec + 25) return true;
        }
    }
    return false;
}

function moveToNextOrDiscover(isDynamicMode, targetMaxN, activeRooms, curIdx, W, H, enterWaitSec) {
    if (isDynamicMode && activeRooms.length < targetMaxN && !hasUrgentRoomInQueue(activeRooms, curIdx)) {
        writeLog("搜寻新房间凑满 " + targetMaxN + " 个");
        discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec);
    } else if (activeRooms.length > 0) {
        let bestPick = pickBestRoomByCountdown(activeRooms, curIdx);
        let nextIdx = bestPick.idx !== -1 ? bestPick.idx : 0;
        let nextRoom = activeRooms[nextIdx];
        if (switchRoomDispatcher(nextRoom, activeRooms, W, H)) {
            waitRoomReadyPatiently(nextRoom.name, activeRooms, W, H, enterWaitSec);
        }
    }
}

function discoverNextCandidateRoom(activeRooms, W, H, enterWaitSec) {
    let method = storage.get("switchMethod", "list");
    if (method === "list") {
        return enterUnexploredRoomFromList(activeRooms, W, H);
    }

    let sx = Math.floor(W * 0.5) + random(-30, 30);
    let ex = Math.floor(W * 0.5) + random(-30, 30);
    swipe(sx, Math.floor(H * 0.78), ex, Math.floor(H * 0.22), random(350, 480));
    sleep(random(2200, 3000));

    let sniff = sniffCurrentRoom(W, H, activeRooms);
    probeNewRoomForTargetPrize(W, H, sniff, activeRooms, enterWaitSec);
}


// 上下滑强刷刷新直播间组件 (彻底破解开奖后新福袋不显示渲染的客户端Bug)
function forceRefreshStreamBySwipe(W, H) {
    waitIfPaused();
    let sx = Math.floor(W * 0.5) + random(-25, 25);
    let ex = Math.floor(W * 0.5) + random(-25, 25);
    swipe(sx, Math.floor(H * 0.72), ex, Math.floor(H * 0.28), random(350, 450));
    sleepWithPauseCheck(random(1100, 1500));
    swipe(ex, Math.floor(H * 0.28), sx, Math.floor(H * 0.72), random(350, 450));
    sleepWithPauseCheck(random(1200, 1600));
}

// 寻找队列中其他房间最快开奖的房间信息
function findSoonerRoomExcludingCurrent(activeRooms, curIdx) {
    let now = Date.now();
    let best = null;
    let minRem = 9999;
    for (let i = 0; i < activeRooms.length; i++) {
        if (i === curIdx) continue;
        let r = activeRooms[i];
        if (!r.isLive || r.isBadPrize || r.isFanClubBlocked) continue;
        if (r.currentBagEndAt > now) {
            let rem = Math.round((r.currentBagEndAt - now) / 1000);
            if (rem > 18 && rem < minRem) {
                minRem = rem;
                best = { idx: i, room: r, remSec: rem };
            }
        }
    }
    return best;
}

function resetRoomBagState(room) {
    room.currentBagEndAt = 0;
    room.targetJoinSec = generateRandomJoinSec();
    room.inspectedBagId = "";
    room.isJoined = false;
    room.isBadPrize = false;
    room.isFanClubBlocked = false;
}

function pickBestRoomByCountdown(activeRooms, curIdx) {
    let now = Date.now();
    let curRem = (curIdx >= 0 && curIdx < activeRooms.length && activeRooms[curIdx].currentBagEndAt > now)
        ? (activeRooms[curIdx].currentBagEndAt - now) / 1000 : 9999;

    // 0. 定期复苏曾标为下播的房间（90秒重试）
    for (let i = 0; i < activeRooms.length; i++) {
        if (!activeRooms[i].isLive && (now - activeRooms[i].lastCheckedAt > 90000)) {
            activeRooms[i].isLive = true;
            activeRooms[i].failEnterCount = 0;
        }
    }

    // 1. 紧急压哨优先 (URGENT_SOONER: 18~85s 且快开奖)
    for (let i = 0; i < activeRooms.length; i++) {
        if (i === curIdx) continue;
        let r = activeRooms[i];
        if (!r.isLive || r.isBadPrize || r.isFanClubBlocked) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            if (rem > 18 && rem <= 85 && rem < curRem - 10) {
                return { idx: i, reason: "URGENT_SOONER" };
            }
        }
    }

    // 2. 未探查房间优先 (UNCHECKED: lastCheckedAt === 0)
    for (let i = 1; i <= activeRooms.length; i++) {
        let idx = (Math.max(0, curIdx) + i) % activeRooms.length;
        if (idx === curIdx) continue;
        let r = activeRooms[idx];
        if (!r.isLive) continue;
        if (r.lastCheckedAt === 0 && r.currentBagEndAt <= now) {
            return { idx: idx, reason: "UNCHECKED" };
        }
    }

    // 3. 常规更早开奖 (SOONER: 比当前房早至少 15 秒)
    let soonestIdx = -1;
    let soonestRem = (curIdx >= 0 && curIdx < activeRooms.length && (activeRooms[curIdx].isBadPrize || activeRooms[curIdx].isFanClubBlocked)) ? 9999 : (curRem - 15);

    for (let i = 0; i < activeRooms.length; i++) {
        if (i === curIdx) continue;
        let r = activeRooms[i];
        if (!r.isLive || r.isBadPrize || r.isFanClubBlocked) continue;
        if (r.currentBagEndAt > now) {
            let rem = (r.currentBagEndAt - now) / 1000;
            if (rem > 18 && rem < soonestRem) {
                soonestRem = rem;
                soonestIdx = i;
            }
        }
    }
    if (soonestIdx !== -1) {
        return { idx: soonestIdx, reason: "SOONER" };
    }

    // 4. 空档期主动重扫暂无福袋房间 (RECHECK_NO_BAG：空档期且距上次检测已过35秒)
    if (storage.get("recheckNoBagRooms", true) && curRem > 110) {
        for (let i = 0; i < activeRooms.length; i++) {
            if (i === curIdx) continue;
            let r = activeRooms[i];
            if (!r.isLive || r.isBadPrize || r.isFanClubBlocked) continue;
            if ((r.bagState === "NO_BAG" || r.bagState === "UNCHECKED") && (now - r.lastCheckedAt > 35000)) {
                return { idx: i, reason: "RECHECK_NO_BAG" };
            }
        }
    }

    // 5. 常规复查暂无福袋的房间 (REPROBE: 超 40 秒)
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
        if (txt.indexOf("未中奖") !== -1 || txt.indexOf("很遗憾") !== -1 || txt.indexOf("我知道了") !== -1 || txt.indexOf("开心收下") !== -1) {
            writeLog("清理结算弹窗: " + txt);
            safeClick(res[i].bounds.centerX(), res[i].bounds.centerY() + offsetY, 10);
            resetRoomBagState(curRoom);
            sleep(1200);
            return "CLOSED_RESULT";
        }
        if (txt.indexOf("恭喜你获得") !== -1 || txt.indexOf("中奖啦") !== -1 || txt.indexOf("中奖") !== -1) {
            let curBagId = computeBagId(curRoom.name, curRoom.currentBagEndAt);
            if (curRoom.lastWinBagId !== curBagId) {
                curRoom.lastWinBagId = curBagId;
                storage.put("winCount", storage.get("winCount", 0) + 1);
                refreshStatUI();
                writeLog("🎉🎉🎉 恭喜中奖！已记录入库！");
                device.vibrate(2000);
            }
            safeClick(res[i].bounds.centerX(), res[i].bounds.centerY() + offsetY, 10);
            resetRoomBagState(curRoom);
            sleep(1200);
            return "WIN";
        }
    }
    return "NONE";
}

function checkIsStreamClosed() {
    let node = textContains("直播已结束").findOne(200) || textContains("已下播").findOne(200);
    return !!node;
}

