"ui";

/**
 * ============================================================================
 * 抖音福袋助手 · 雷电模拟器版 v43-1分钟-12-2（房名识别重构修复 + 防误并同品牌直播间 + 双12红袋极速版）
 * ============================================================================
 *
 * 在 v43-1分钟-12 的双12红袋适配与极速引擎基础上，重点修复新关注直播间「读不了房名 / 读错成别家」问题：
 *   1. 【房名校验修复】移出 UI_NOISE 中误杀「XXX直播间」的裸词「直播」，放宽商城/精选等店名合法性，
 *      修复长主播昵称触发 liveRoomUiHit 递归栈溢出静默读空问题，清理「返回/2件新品/半年42万人已买」等副行标签。
 *   2. 【同品牌防误并】重写 sameShop / roomKey / canonicalTitle：区分旗舰店/专卖店/直播间/官旗号与分店编号，
 *      不再用“前2字相同”把「沃鼎无界官方直播间」误归并成「沃鼎官方旗舰店」；无障碍节点直读不再做模糊归并。
 *   3. 【识名定位加固】扩大 OCR 标题框右边界(0.535W)防长店名截尾，按位置行序优选上行主标题，增补高对比白字兜底，
 *      同步 shouji-v43-1.5 列表防误触重整与下播页读名防「直播」误杀修复。
 * ============================================================================
 */

// ==================== 0. 存储与可调参数 ====================

let storage = storages.create("dsfudai_leidian_1min");
(function init1MinDefaults() {
    try {
        if (!storage.get("v43_1min_inited", false)) {
            let oldSt = storages.create("dsfudai_leidian_v1");
            let copyKeys = [
                "prizeWhiteWords", "prizeBlackWords", "onlyTargetPrize",
                "unknownAsTarget", "weakRodAsTarget", "fanClubMode",
                "swipePct", "swipeMs", "edgeSwipePct", "fastTravel",
                "travelBudgetSec", "endedReenterSec", "randomLike",
                "likeMin", "likeMax", "likePerHour", "strictClickGuard",
                "lostRecoverSec", "autoHome", "noRoomHome",
                "enterWaitSec", "enterSettleMs", "timeGapWaitSec",
                "timeGapRetrySec", "timeBugCoolSec", "verifyMinRemainSec",
                "joinConfirmMs", "manualHoldSec", "verifyHoldSec", "verifyBagWaitMs",
                "joinCount", "winCount"
            ];
            for (let i = 0; i < copyKeys.length; i++) {
                let k = copyKeys[i];
                if (oldSt.contains(k) && !storage.contains(k)) {
                    storage.put(k, oldSt.get(k));
                }
            }
            storage.put("patrolMaxN", 2);
            storage.put("immediateJoin", false);
            storage.put("leaveAfterJoin", false);
            storage.put("joinMinSec", 25);
            storage.put("joinMaxSec", 50);
            storage.put("rushDrawSec", 75);
            storage.put("stayGuardSec", 70);
            storage.put("newBagWaitSec", 16);
            storage.put("singleIdleRefreshSec", 90);
            storage.put("maxIdleMin", 40);
            storage.put("rescanUnknown", true);
            storage.put("autoDiscover", true);
            storage.put("twoPassScan", true);
            storage.put("v43_1min_inited", true);
        }
        if (!storage.get("v43_1min_v2_inited", false)) {
            // 【1分钟-2】手动「验」默认验完立即交回主循环（verifyHoldSec 改为 0 秒，不再原地干等 8 秒）
            storage.put("verifyHoldSec", 0);
            storage.put("v43_1min_v2_inited", true);
        }
        if (!storage.get("v43_1min_he_inited", false)) {
            storage.put("verifyHoldSec", 0);
            storage.put("colorIconDetect", true);
            storage.put("fastTravel", true);
            if (!storage.contains("enterWaitSec") || parseInt(storage.get("enterWaitSec", 16), 10) >= 16) {
                storage.put("enterWaitSec", 14);
            }
            storage.put("v43_1min_he_inited", true);
        }
    } catch (e) { }
})();

// 屏幕比例常量：按雷电模拟器 1080x1920 实测标定（换分辨率只需微调这里）
//
// 标定依据（3 张 1080x1920 实机截图像素测量，福袋有 3 种摆位）：
//   ① 券在右、福袋在左：福袋袋身 x 45~180，倒计时 05:42 在 y 380~405
//   ② 券在左、福袋在右：福袋袋身 x 160~265，倒计时 10:36 在 y 385~420
//   ③ 已参与（无时间）：福袋袋身 x 45~180，下方写「待参与」y 380~410
//   → 福袋袋身整体范围 x 0.042~0.245、y 0.164~0.224；洋红密度峰值中心 (0.061~0.217, 0.178~0.207)
//   → 店名带 y 0.052~0.082；弹窗顶 y ≈ 0.349（留余量取 0.330）；底部按钮中心 y ≈ 0.928
//
// 【重要】福袋横向位置会变（券可能排在它左边，也可能排在右边，最多差 100px），
// 所以识别不靠固定槽位，而是「在宽扫描带里找洋红密度最大的那块」——见 findBagIcon()。
const C = {
    // 左上角「福袋 + 券」扫描带
    // 【v4】上限 0.322 → 0.470：实测「券在最左（x≈6%）、福袋被挤到它右边」时，
    //   袋身中心在 x≈0.38（截图像素 366~459），0.322 的旧带子完全扫不到。
    //   扩展区只认「洋红多、几乎没橙色」的块（券是橙色，占比 0.36~0.42，会被排除）。
    iconY1: 0.138,          // 扫描带上边界（袋身上沿 0.154 再留余量）
    iconY2: 0.335,          // 扫描带下边界
    iconYDeep: 0.236,       // 【v29】超过这条线算「下方框」(0.234~0.309)：有抢购/活动横幅，判据要更严
    pillY: 0.178,           // 【v29】上框倒计时文字窄带（覆盖 0.178~0.236H，与下框无缝衔接）
    pillH: 0.058,           // 上框窄带高度
    pillY2: 0.236,          // 【v29】下方框倒计时文字带（覆盖 0.236~0.320H）
    pillH2: 0.084,          // 下方框文字带高度
    scanXMax: 0.470,        // 扫描带最右边界（券展开时袋可到 43%W）
    scanXCore: 0.322,       // 旧带子边界；x 超过它的候选要额外过「密+少橙」的严判
    slotA_L: 0.012, slotA_W: 0.160,   // 槽块A：福袋在左（券在右）
    slotB_L: 0.155, slotB_W: 0.167,   // 槽块B：福袋在右（券在左）
    bagBoxW: 0.080,         // 袋身宽度（密度校验框宽 0.080W，紧贴 1080 下双12/粉紫袋身）
    bagBoxH: 0.042,         // 袋身高度（0.042H，避开周边横幅与底部胶囊背景）
    bagPinkMin: 0.095,      // 密度阈值：袋身实测 0.11~0.21；背景装饰 < 0.03
    couponOrgMin: 0.180,    // 【v18】橙色密度闸门：券实测 0.36~0.42，袋身 <0.02。
    //   只用在「文字兜底」那两条路上——袋身图标那条本来就有 d.org>d.ratio 的严判。
    //   为什么单独给个数：兜底路径看到的是「08:45」这种光秃秃的倒计时，
    //   没有「券/领」字样可过滤，只能靠它脚下的颜色认。
    iconOffsetY: 0.014,     // 从倒计时文字往上这么多，就是福袋肚子中心

    // 店名标题（右边界扩至 0.535W 兼容 10~11 字长房名，仍停在红心/关注按钮 0.545W 左侧）
    titleL: 0.130, titleT: 0.046, titleW: 0.405, titleH: 0.036,

    // 半屏福袋弹窗
    popupTop: 0.330,
    popupH: 0.670,
    joinBtnY: 0.905,        // 【v29】实测截图「一键发表评论」在 0.871~0.938H，中心 0.905H

    // 直播列表页
    listTop: 0.110,
    listH: 0.865,
    listCardTop: 0.160,
    listCardBottom: 0.960,
    // 【v19】closeBtnX/Y 是「关闭直播间」的 X。v19 起 ensureLiveList() 不再点它 ——
    //   【v29】按 9 张实测截图修正 X 中心为 (0.938, 0.079)，仅下播页兜底对照。
    closeBtnX: 0.938, closeBtnY: 0.079,
    enterRootX: 0.250, enterRootY: 0.320,

    // 【v19】推荐流识别：顶部 tab 带 + 右侧竖排互动栏
    // 【v29】顶部 tab 带扩大至 0.025~0.105H，兼容不同状态栏高度下的「关注/推荐/朋友/商城」
    feedTabT: 0.025, feedTabH: 0.080,
    feedRailL: 0.800, feedRailT: 0.360,    // 右侧「头像/点赞/评论/收藏/分享」竖排
    feedRailW: 0.200, feedRailH: 0.500,

    // 滑动（距离/时长改为界面可调，这里只留起始位置）
    swipeStartY: 0.500,     // 【v31】起手 Y 移至屏幕正中（纯视频空白区，避开热卖商品卡与评论/字幕区）
    swipeMidX: 0.500,
    swipeJitterX: 0.030,

    // 结果弹窗检测带
    resultTop: 0.200, resultH: 0.660
};

const DEF_WHITE = "钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿";
const DEF_BLACK = "竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩";

// 【v23 修】巡查房间数上限：保存 / 运行时 / 浮窗行数三处共用这一个数。
//   以前三处各写 6（saveUIConfigs 的 Math.min(6,…) 会把 7 悄悄压成 6，
//   浮窗也只有 fwL0~fwL5 六个控件），所以「设了 7 间只跑 6 间」。
//   要再放开，改这里 + 确认浮窗 line 控件数量够（fwL0~fwL11 共 12 个）。
const PATROL_MAX_LIMIT = 12;
const TARGET_MAX_LIMIT = 4;

// 【v24】常规滑动距离上限。实测 >23% 抖音会把这一下手势交给外层容器，
//   结果就是「滑到随机直播间」—— 之后读到的房名/福袋全是别人的，整局乱掉。
//   · 设置里填再大也按 23 跑（存的时候也压到 23）；
//   · 「滑空后 +6% 补救滑」同样封顶 23（v23 是 18+6=24，已经越线）；
//   · 唯一例外：只剩最后一间、要冲出关注流，那条走 edgeSwipePct（默认 30，单独配置）。
const SWIPE_PCT_MAX = 23;

// 常规滑动距离（已封顶），所有「按设置滑」的地方都必须走这个函数
function swipePctCfg() {
    return Math.min(SWIPE_PCT_MAX, cfgNum("swipePct", 18, 8, 45));
}

// ==================== 1. UI 配置界面 ====================
ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="抖音福袋助手 · 雷电 v43-1分钟-12-2" textSize="19sp" textColor="#1A1A1A" textStyle="bold" marginBottom="2"/>
            <text text="双12红袋与极速引擎 ｜ 房名精准识别（直播间/同品牌防误并） ｜ 弹窗时间唯一权威" textSize="10.5sp" textColor="#0066CC" marginBottom="8"/>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、目标选房与巡查参数" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal gravity="center_vertical">
                        <text text="目标房间数" textSize="12sp" w="95dp"/>
                        <input id="patrolMaxN" inputType="number" text="{{storage.get('patrolMaxN','2')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="个（推荐 2；支持 1~4）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical" marginTop="2">
                        <text text="指定店名关键词" textSize="12sp" w="95dp"/>
                        <input id="targetRoomsText" text="{{storage.get('targetRoomsText','')}}" hint="如 汉鼎官方,汉鼎户外（留空=当前房+选）" w="*" textSize="11.5sp" singleLine="true"/>
                    </horizontal>
                    <text text="填了关键词：哪怕目标排在第4、第6格也会精准只守这几家，路过无关房自动跳过；留空：启动时所在房自动为1号，也可随时手动滑去任意房点浮窗「选」设为目标。" textSize="10sp" textColor="#888888" marginTop="1" marginBottom="3"/>
                    <horizontal gravity="center_vertical">
                        <text text="进房等福袋" textSize="12sp" w="95dp"/>
                        <input id="enterWaitSec" inputType="number" text="{{storage.get('enterWaitSec','14')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 14；实测 12~15 秒才出袋，见袋秒扫不等满）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="纯字防误点延迟" textSize="12sp" w="95dp"/>
                        <input id="enterSettleMs" inputType="number" text="{{storage.get('enterSettleMs','1200')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="毫秒（像素0延迟秒扫，仅推迟纯文字防误点券）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="专程校时等" textSize="12sp" w="95dp"/>
                        <input id="timeGapWaitSec" inputType="number" text="{{storage.get('timeGapWaitSec','18')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 18；专门去登记时间的房，等不到就冷却）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="读时失败冷却" textSize="12sp" w="95dp"/>
                        <input id="timeGapRetrySec" inputType="number" text="{{storage.get('timeGapRetrySec','50')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 50；有袋读不到倒计时就隔这么久）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="开奖后等新袋" textSize="12sp" w="95dp"/>
                        <input id="newBagWaitSec" inputType="number" text="{{storage.get('newBagWaitSec','16')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 16；原地等不到才强刷，强刷回来保底16s）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="单房无袋补刷" textSize="12sp" w="95dp"/>
                        <input id="singleIdleRefreshSec" inputType="number" text="{{storage.get('singleIdleRefreshSec','90')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒（0=关；只剩1间且一直无袋时自动强刷防卡图标）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="无福袋超时" textSize="12sp" w="95dp"/>
                        <input id="maxIdleMin" inputType="number" text="{{storage.get('maxIdleMin','40')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="分钟自动停止" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <Switch id="rescanToggle" text="空档期回去重扫“未知/没有福袋”的房间" checked="{{storage.get('rescanUnknown', true)}}" textSize="12sp" marginTop="3"/>
                    <Switch id="autoDiscoverToggle" text="房间没找齐时，自己下滑补找新直播间" checked="{{storage.get('autoDiscover', true)}}" textSize="12sp" marginTop="3"/>
                    <text text="开局巡查一定会找满上面设定的间数（有房快开奖时先回去，开完再接着找）；这个开关只管「中途」房间不够时是否还要再找。" textSize="10sp" textColor="#888888" marginTop="1" marginBottom="2"/>
                    <Switch id="twoPassScanToggle" text="开局分两趟：先只读房名，再逐间读时间" checked="{{storage.get('twoPassScan', true)}}" textSize="12sp" marginTop="3"/>
                    <text text="开（推荐）：第一趟只读名，约 2 秒/间（6 间约 12 秒），先拿到完整房间名单；第二趟再逐间等袋读时间，设 4 间以上更稳。关：边找边读（v40 已修复空档期优先补齐 4~6 间不再被 1~3 间回访卡住）。" textSize="10sp" textColor="#888888" marginTop="1" marginBottom="2"/>
                    <text text="── 时间异常（v23）──" textSize="11.5sp" textColor="#333333" marginTop="6" marginBottom="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="异常冷却" textSize="12sp" w="95dp"/>
                        <input id="timeBugCoolSec" inputType="number" text="{{storage.get('timeBugCoolSec','120')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 120；60~600）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <text text="直播间自己的 bug：左上角胶囊还有几分钟，点开弹窗却已经「00:00 开奖结束」。识别到就标「时间异常」，去别的最短房，过这么久再回来重查。设太小会在这间房上反复白跑。" textSize="10sp" textColor="#888888" marginTop="1" marginBottom="2"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、报名策略" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="immediateJoinToggle" text="进房即报名（关=1分钟窗口内再报名，本版默认关）" checked="{{storage.get('immediateJoin', false)}}" textSize="12sp"/>
                    <Switch id="leaveAfterJoinToggle" text="报名后离开去报其它房（关=报完死守到开奖，本版默认关）" checked="{{storage.get('leaveAfterJoin', false)}}" textSize="12sp"/>
                    <text text="说明：未报名前离开不会丢抽奖资格，所以本版会自动去扫未知房、永远切去更短时间的房蹲守；一旦到点报完名，就会就地锁死到开奖。" textSize="10sp" textColor="#AA5500" marginTop="2" marginBottom="3"/>
                    <horizontal gravity="center_vertical">
                        <text text="赶开奖阈值" textSize="12sp" w="95dp"/>
                        <input id="rushDrawSec" inputType="number" text="{{storage.get('rushDrawSec','75')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 70~85；提前动身+15s渲染刚好进窗口）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="留守阈值" textSize="12sp" w="95dp"/>
                        <input id="stayGuardSec" inputType="number" text="{{storage.get('stayGuardSec','70')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（建议大于报名窗口上限，默认 70）内死守本房" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="报名窗口" textSize="12sp" w="95dp"/>
                        <input id="joinMinSec" inputType="number" text="{{storage.get('joinMinSec','25')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="~" textSize="12sp"/>
                        <input id="joinMaxSec" inputType="number" text="{{storage.get('joinMaxSec','50')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="秒（1分钟版推荐 25~50，届时报名后锁房）" textSize="10.5sp" textColor="#0066CC"/>
                    </horizontal>
                    <text text="── 守房验证（v39 单次验证）──" textSize="11.5sp" textColor="#333333" marginTop="6" marginBottom="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="验证最少剩" textSize="12sp" w="95dp"/>
                        <input id="verifyMinRemainSec" inputType="number" text="{{storage.get('verifyMinRemainSec','30')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 30；10~120）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <text text="同一福袋已报名后最多只开窗验证一次（已确认「任务已完成」+弹窗时间时直接跳过），不再按固定间隔反复开窗；低于此剩余秒数不再开窗以免挡开奖。" textSize="10sp" textColor="#888888" marginTop="1"/>
                    <horizontal gravity="center_vertical" marginTop="4">
                        <text text="报名确认等待" textSize="12sp" w="95dp"/>
                        <input id="joinConfirmMs" inputType="number" text="{{storage.get('joinConfirmMs','380')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="毫秒（推荐 380；180~1200）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <text text="点完「一键发表评论」后先立刻显示「已报」，等待这么久做极速快检（检测到弹窗已关闭直接放行）；老机/卡顿时可调到 600~900。" textSize="10sp" textColor="#888888" marginTop="1" marginBottom="2"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、奖品过滤（只认鱼竿）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="onlyTargetToggle" text="开启奖品过滤（非鱼竿不报名）" checked="{{storage.get('onlyTargetPrize', true)}}" textSize="12sp" marginBottom="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="必含词" textSize="12sp" w="62dp"/>
                        <input id="prizeWhiteWords" text="{{storage.get('prizeWhiteWords','钓竿,鱼竿,手竿,台钓竿,综合竿,大物竿,鲤竿,鲫竿,战斗竿,路亚竿')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="排除词" textSize="12sp" w="62dp"/>
                        <input id="prizeBlackWords" text="{{storage.get('prizeBlackWords','竿包,杆包,竿架,支架,浮漂,鱼线,线组,鱼护,钓椅,钓伞,饵料,鱼钩')}}" w="*" textSize="11sp" singleLine="true"/>
                    </horizontal>
                    <Switch id="unknownAsTargetToggle" text="读不出奖品（纯图片/识别空）时按“目标”处理" checked="{{storage.get('unknownAsTarget', true)}}" textSize="12sp"/>
                    <Switch id="weakRodToggle" text="只出现单个“竿”字也算目标（会更宽）" checked="{{storage.get('weakRodAsTarget', true)}}" textSize="12sp"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="四、粉丝团与互动" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <radiogroup id="fanClubGroup" orientation="vertical">
                        <radio id="fcOff" text="遇到需要粉丝团的福袋：跳过（不花钱，推荐）" checked="{{storage.get('fanClubMode','off') === 'off'}}" textSize="12sp"/>
                        <radio id="fcAuto" text="遇到需要粉丝团的福袋：自动加入（会消耗 1 抖币！）" checked="{{storage.get('fanClubMode','off') === 'auto'}}" textSize="12sp"/>
                    </radiogroup>
                    <Switch id="randomLikeToggle" text="等待时拟人点赞（弹窗打开/开奖前5秒不点）" checked="{{storage.get('randomLike', true)}}" textSize="12sp" marginTop="2"/>
                    <horizontal gravity="center_vertical">
                        <text text="兴奋时连点" textSize="12sp" w="95dp"/>
                        <input id="likeMin" inputType="number" text="{{storage.get('likeMin','10')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="~" textSize="12sp"/>
                        <input id="likeMax" inputType="number" text="{{storage.get('likeMax','30')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="下（多数只点 1~3 下）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="每小时最多" textSize="12sp" w="95dp"/>
                        <input id="likePerHour" inputType="number" text="{{storage.get('likePerHour','45')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="轮（超了只点 1~2 下）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <Switch id="autoHomeToggle" text="超时无目标时退回桌面" checked="{{storage.get('autoHome', false)}}" textSize="12sp"/>
                    <Switch id="noRoomHomeToggle" text="直播间全部关闭时退回桌面并结束" checked="{{storage.get('noRoomHome', true)}}" textSize="12sp"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="五、设备适配（雷电 1080×1920）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal gravity="center_vertical">
                        <text text="滑动距离" textSize="12sp" w="95dp"/>
                        <input id="swipePct" inputType="number" text="{{storage.get('swipePct','18')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="% 屏幕高度（推荐 18；上限 23）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <text text="超过 23% 抖音会把手势交给外层容器，直接滑到「随机直播间」—— 之后读到的房名和福袋全是别人的。所以这一项、以及「滑空后 +6% 再试一次」的补救滑，都封顶 23%。" textSize="10sp" textColor="#888888" marginTop="1"/>
                    <horizontal gravity="center_vertical">
                        <text text="边界强刷" textSize="12sp" w="95dp"/>
                        <input id="edgeSwipePct" inputType="number" text="{{storage.get('edgeSwipePct','30')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="% 屏幕高度（20~45；只有这一项允许超 23%）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <text text="只在「只剩最后一间房、上下都翻不动」时用：用这个距离冲出关注流再滑回来。实测 18% 冲不动、30% 可以。" textSize="10sp" textColor="#888888" marginTop="1"/>
                    <horizontal gravity="center_vertical">
                        <text text="滑动时长" textSize="12sp" w="95dp"/>
                        <input id="swipeMs" inputType="number" text="{{storage.get('swipeMs','150')}}" w="42dp" textSize="12sp" gravity="center"/>
                        <text text="毫秒（手机 100~300 都行，模拟器 130~180 最稳）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <Switch id="fastTravelToggle" text="快速转场（位置已知就连滑过去，中间房不停下来识别）" checked="{{storage.get('fastTravel', true)}}" textSize="12sp" marginTop="3"/>
                    <text text="关掉后恢复逐格走：每经过一间房都读店名 + 查弹窗，一格慢 2~3 秒，但更不容易滑过头。" textSize="10sp" textColor="#888888" marginBottom="2"/>
                    <horizontal gravity="center_vertical" marginTop="3">
                        <text text="单次转场上限" textSize="12sp" w="95dp"/>
                        <input id="travelBudgetSec" inputType="number" text="{{storage.get('travelBudgetSec','20')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 20；8~60）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <text text="一趟转场最多花这么久，超了就认输、交给调度换目标。旧版没有上限，在关注流边界上能烧掉 2 分钟（足够另一间房开完奖）。" textSize="10sp" textColor="#888888" marginTop="1"/>
                    <horizontal gravity="center_vertical" marginTop="4">
                        <text text="下播页重进" textSize="12sp" w="95dp"/>
                        <input id="endedReenterSec" inputType="number" text="{{storage.get('endedReenterSec','14')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（推荐 14；6~30）" textSize="11sp" textColor="#666666"/>
                    </horizontal>
                    <text text="滑进「直播已结束」页时：关掉那一间 → 点 X 回关注列表 → 按房名找卡片重进，最多找这么久；超时就直接点第一张卡。设备慢可调到 20。" textSize="10sp" textColor="#888888" marginTop="1"/>
                    <text id="screenInfoText" text="屏幕：启动时检测" textSize="10.5sp" textColor="#0066CC" marginTop="2"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="六、手动按钮（浮窗 上 / 下 / 验 / 自 / 选）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal gravity="center_vertical">
                        <text text="上/下/自 值守" textSize="12sp" w="95dp"/>
                        <input id="manualHoldSec" inputType="number" text="{{storage.get('manualHoldSec','30')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（切过去后这段时间不被调度搬走）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="验后 值守" textSize="12sp" w="95dp"/>
                        <input id="verifyHoldSec" inputType="number" text="{{storage.get('verifyHoldSec','0')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（默认 0=验完立刻回主循环；想多看几秒可填 2~8）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <horizontal gravity="center_vertical">
                        <text text="验时等袋" textSize="12sp" w="95dp"/>
                        <input id="verifyBagWaitMs" inputType="number" text="{{storage.get('verifyBagWaitMs','1500')}}" w="52dp" textSize="12sp" gravity="center"/>
                        <text text="毫秒（按了「验」但袋还没渲染出来的等待）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <text text="说明：这三个值只影响「按完按钮后的行为」，调速不靠它们；「验时等袋」调大只会让等不到袋的情况更慢。" textSize="10sp" textColor="#888888" marginTop="3"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="七、防误点与自救" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <Switch id="strictClickGuardToggle" text="点前像素复核（防点到左上角的券）" checked="{{storage.get('strictClickGuard', true)}}" textSize="12sp" marginTop="2"/>
                    <text text="点开福袋前，在候选位置 ±14% 屏宽内重新找「洋红袋身最密」的那一点；找不到就这一趟不点。券和福袋并排时（券在左·袋在右，或反过来）就靠它区分。关掉=退回 v18 行为。" textSize="10sp" textColor="#888888" marginBottom="3"/>
                    <horizontal gravity="center_vertical">
                        <text text="自救阈值" textSize="12sp" w="95dp"/>
                        <input id="lostRecoverSec" inputType="number" text="{{storage.get('lostRecoverSec','18')}}" w="46dp" textSize="12sp" gravity="center"/>
                        <text text="秒（读不到店名超过这么久 → 回关注页重进）" textSize="10.5sp" textColor="#666666"/>
                    </horizontal>
                    <text text="说明：脚本绝不会再点右上角那个 X（在直播间里它就是「关闭直播间」）。读不到店名时的出口只有两个：点顶部「关注」标签、按系统返回键。连续 6 次自救都回不到直播间才会停。" textSize="10sp" textColor="#888888" marginTop="3"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="八、数据看板" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <text id="statText" text="累计参与：0 次 | 累计中奖：0 次" textSize="13sp" textColor="#0066CC"/>
                    <text id="logText" text="最近：等待启动..." textSize="10.5sp" textColor="#555555" marginTop="3"/>
                    <horizontal marginTop="3">
                        <button id="resetStatBtn" text="清零统计" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                        <button id="openLogBtn" text="查看日志文件" style="Widget.AppCompat.Button.Borderless" w="auto" h="34dp" textSize="11sp"/>
                    </horizontal>
                </vertical>
            </card>

            <horizontal marginTop="6">
                <button id="startBtn" text="保存并启动" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="46dp" textSize="15sp"/>
                <button id="stopBtn" text="停止运行" w="105dp" h="46dp" textSize="14sp" marginLeft="8"/>
            </horizontal>
        </vertical>
    </ScrollView>
);

// ==================== 2. 全局状态 ====================

let workThread = null;
let floatWindow = null;
let isPaused = false;
let isRunning = false;

let W = 0;
let H = 0;

let rooms = [];        // 房间记录（按店名去重）
let order = [];        // 关注流里的物理顺序（店名）
let curPos = -1;       // 当前所在物理位置
let curName = "";      // 当前识别到的店名
let expectedCurRoom = "";  // 【v41】脚本最近一次主动落位/确认的房间名（识别人手动滑房）
let dir = 1;           // 巡查方向 1=下滑
// 【v21】巡查进度记忆：已经扫到的最深处（房间名 + 它在 order 里的位置）。
//   为什么要它：每进一间房要等 16 秒袋才出现，而调度每隔 20~40 秒就会把人搬走一次，
//   从 curRoom 重新往下滑，每次只前进一格又被打断 → 6 间房永远只在 1、2、3 之间打转。
let sweepDeepest = "";
let sweepDeepestPos = -1;
let stopReason = "";   // 【v9】非空 = 该结束运行了（例如关注列表里一个直播间都没有了）
let pendingHome = false;   // 【v9】结束前要回桌面（等主循环收尾后再执行，别在阻塞函数里切 App）

let lastFoundBagGlobalAt = 0;
let lastLikeAt = 0;         // 上一轮点赞的开始时间
let likeSkipUntil = 0;      // 长静默截止时间（「在看，手没动」）
let likeBursts = [];        // 最近一小时每轮点赞的开始时间（做小时上限）
let likeAnchor = null;      // 拇指锚点：跨轮次保持，顺着一个方向慢慢挪
let lastNavAt = 0;          // 最近一次换房（滑动/进列表/按名字导航）的时间戳
let lastBackNavAt = 0;      // 【v29】最近一次系统 back() 的时刻（防止短时间连按两次退到推荐流）
let lastLiveUiHitAt = 0;    // 【v29】最近一次确认在直播间内（锚点命中）的时刻
let logPath = "";

let _titleCache = { frameAt: 0, frameRef: null, strict: "", strictSet: false, loose: "", looseSet: false };
let _liveInputCache = { at: 0, val: false };
let _pinkBtnFrameCache = { at: -1, frameRef: null, res: null };
let _joinBandFrameCache = { at: -1, frameRef: null, res: null };
function dropTitleCache() {
    _titleCache.frameAt = 0;
    _titleCache.frameRef = null;
    _titleCache.strict = "";
    _titleCache.strictSet = false;
    _titleCache.loose = "";
    _titleCache.looseSet = false;
}
function invalidateUiFastCaches() { dropTitleCache(); _liveInputCache.at = 0; }

function markNav() {
    lastNavAt = Date.now();
    lastFeedCheckAt = 0;
    lastListChkAt = 0;
    _lastOpenedPopup = null;
    invalidateUiFastCaches();
}

// 【v11】浮窗手动干预（上/下/验）。
// 按钮回调跑在 UI 线程，只允许「下单」，绝不允许直接 swipe/press ——
// 否则会和主循环同时操作屏幕，屏幕被滑到一半、readTitle 读到中间态，
// v8 修掉的那类「读 A 房写 B 房」会立刻回来。真正动手的是工作线程。
let manualReq = "";         // "prev" | "next" | "verify" | ""
let manualReqAt = 0;        // 下单时间（超时未执行就丢弃，防止一直挂着）
let manualBusy = false;     // 正在执行手动指令
let manualHoldUntil = 0;    // 手动干预后的值守窗口：期间不为了别的房离开本房

// 【v15】「房间还没找齐」时的试探房冷却（v20 起由 patrolRetryAt / lastPatrolAt 接管）。

// 【v20】巡查续扫：开局巡查被「有房快开奖」打断、或房间没找齐时，把剩下的间数继续找完。
//   v15 的探房只挂在 STAY(rem>200) 一个分支上，调度一钉住就永远轮不到它；
//   现在改成主循环每个决策点都问一次，所以状态也提到外面来。
let patrolHoldUntil = 0;    // 巡查期间短暂按住调度：刚滑到新房，别一两秒就被拉回去
let lastPatrolAt = 0;       // 上一次「下滑找新房」的时间（6~8 秒一格，别把屏滑烂）
let patrolRetryAt = 0;      // 上下都翻不动时的退避（60 秒后再试）
let patrolTailAt = 0;       // 物理确认「关注流到底了」的时间：10 分钟内不再找
let patrolInitial = true;   // 开局「找满设定间数」阶段：不受 autoDiscover 开关影响
let lastPatrolLogAt = 0;    // 巡查日志节流（同一个原因别刷屏）

// 【v28】最近关掉的房。浮窗上打 ✖ 展示，不参与调度 —— 让「房间关了」和「脚本漏了」一眼能分清。
let closedBadges = [];      // [{name, at, offList}]
// 【v28】连续进到「直播已结束」页的次数（60 秒内 ≥3 次就停手，防在全是下播房的列表里打转）
let endedStreak = 0;
let endedStreakAt = 0;
// 【v28】最近一次处理下播页的时间：travelTo 用它判断「这一趟已经因为下播页中止了」
let lastEndedEscapeAt = 0;
// 【v29】最近 2 分钟内已下播/关掉的房间名列表（防两间下播卡在列表里互相乒乓）
let recentClosedNames = [];
// 【v29】刚点开的福袋弹窗详情缓存（省掉开窗后重复 OCR 0.67H）
let _lastOpenedPopup = null;

// 【v28】浮窗位置/收起状态（见文件头【二】）
let floatyFolded = false;    // 用户手动收起（点标题切换）
let floatyOnList = false;    // 当前画面是不是关注列表 —— 决定浮窗停哪儿
let floatyAtTop = false;     // 浮窗现在是不是停在列表页那个位置
let floatyHidden = false;    // setFloatyVisible(false) 期间别把它顺手拉回屏幕
let floatyPeekUntil = 0;     // 列表页点标题：临时展开 6 秒给人看房间表

// 【v33】房间顺序重整 / 静默掉房自愈状态
let needOrderResync = "";      // 待重整房间顺序的原因（由主循环在安全点执行）
let resyncFromTop = false;     // true=已知刚从列表第 1 间进来，省去上爬探顶
let lastResyncAt = 0;          // 上次完成/启动顺序重整的时间（冷却防抖）
let resyncSuppressUntil = 0;   // 单房下播正常重进期间屏蔽「列表页触发重整」
let navStallStreak = 0;        // 连续 travelTo 失败次数（>=2 怀疑顺序错乱，触发重整）
let leftDouyinAt = 0;          // 离开抖音前台的时间戳
let lastFgRoom = "";           // 离开抖音前所在房间名
let pendingFgReturnRoom = "";  // 切回抖音后待核对的离开前房间名
let wasOnLiveList = false;     // 曾在非下播恢复期落入关注列表（再次进房触发重整）
let _listTickerHits = 0;       // 列表页连续命中计数（防单帧闪烁误设 wasOnLiveList）
let lastResyncLogAt = 0;       // 顺序重整日志节流
let singleEmptySince = 0;      // 【1分钟版】单房连续未见袋开始时刻

// ==================== 3. 日志与统计 ====================

function pad2(n) { return (n < 10 ? "0" : "") + n; }

function todayStr() {
    let d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
}

function initLogFile() {
    try {
        files.ensureDir("/sdcard/DeepSeekFudai/");
        logPath = "/sdcard/DeepSeekFudai/log_leidian_1min_12_2_" + todayStr() + ".log";
        files.append(logPath, "\n===== " + new Date().toTimeString().slice(0, 8) + " 启动 Leidian-v43-1分钟-12-2 =====\n");
    } catch (e) {
        logPath = "";
    }
}

function log(msg) {
    let d = new Date();
    let line = "[" + pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()) + "] " + msg;
    try { console.log(line); } catch (e) { }
    if (logPath) { try { files.append(logPath, line + "\n"); } catch (e) { } }
    try {
        ui.run(function () {
            try { if (ui.logText) ui.logText.setText("最近：" + line); } catch (e) { }
        });
    } catch (e) { }
}

function refreshStatUI() {
    let j = parseInt(storage.get("joinCount", 0), 10) || 0;
    let w = parseInt(storage.get("winCount", 0), 10) || 0;
    try {
        ui.run(function () {
            try { if (ui.statText) ui.statText.setText("累计参与：" + j + " 次 | 累计中奖：" + w + " 次"); } catch (e) { }
        });
    } catch (e) { }
}

function countJoinOnce(room, why) {
    if (!room.bagKey) {
        room.bagKey = room.key + "#" + Math.round((room.endAt || Date.now()) / 1000);
    }
    let k = room.bagKey;
    if (room.countedBagKey === k) return false;
    room.countedBagKey = k;
    let n = (parseInt(storage.get("joinCount", 0), 10) || 0) + 1;
    storage.put("joinCount", n);
    refreshStatUI();
    log("✅ 记一次参与 [" + room.name + "] " + why + "（累计 " + n + "）");
    return true;
}

// ==================== 4. 暂停、点击、滑动 ====================

function waitIfPaused() {
    while (isPaused) sleep(250);
}

function pauseSleep(ms) {
    let left = Math.floor(ms);
    while (left > 0) {
        waitIfPaused();
        let s = Math.min(200, left);
        sleep(s);
        left -= s;
    }
}

/**
 * 【v13】可被手动指令打断的睡眠（每 100ms 查一次）。
 *
 * 只给「循环空闲等待」和拟人点赞的间隔用 —— 这两处提前返回没有任何副作用，下一轮会重判。
 * 绝不能拿来替换「点击 / 转场之后等渲染」的睡眠：那里提前返回会读到旧画面，
 * 正是 v8 那类「读 A 房写 B 房」的入口。
 */
function pauseSleepManual(ms) {
    let left = Math.floor(ms);
    while (left > 0) {
        waitIfPaused();
        if (manualPending()) return;
        let s = Math.min(100, left);
        sleep(s);
        left -= s;
    }
}

function safeClick(x, y, off, fast) {
    waitIfPaused();
    let o = off || 8;
    let mo = Math.min(4, o);
    let dx = (random(0, 1) === 0 ? 1 : -1) * random(mo, o);
    let dy = (random(0, 1) === 0 ? 1 : -1) * random(mo, o);
    let tx = Math.max(8, Math.min(W - 8, Math.floor(x + dx)));
    let ty = Math.max(8, Math.min(H - 8, Math.floor(y + dy)));

    let nearFw = !!floatWindow && (tx > W * 0.55 && ty > H * 0.14 && ty < H * 0.62);
    if (nearFw) { try { floatWindow.setTouchable(false); } catch (e) { } sleep(45); }

    try { press(tx, ty, random(40, 80)); } catch (e) { }
    dropFrame();

    if (nearFw) { sleep(45); try { floatWindow.setTouchable(true); } catch (e) { } }

    pauseSleep(fast ? random(480, 760) : random(900, 1400));
}

// 读一个数值型配置（带上下限兜底），避免界面上填了离谱值把脚本带崩
function cfgNum(key, def, lo, hi) {
    let v = parseInt(storage.get(key, def), 10);
    if (isNaN(v)) v = def;
    return Math.max(lo, Math.min(hi, v));
}

/**
 * 【v9】按指定百分比滑一格。
 *
 * 为什么需要它：关注流里只剩最后一间房时，18% 的手势冲不出关注流（抖音的多层
 * 容器要有足够位移才肯把事件交给外层），实测 30% 才能滑到非关注的随机直播间。
 * 但 30% 绝不能拿去当常规巡查距离（正常翻页只要 18%，大了反而容易滑过头）。
 * 所以这里只做「按传入距离滑」，常规巡查仍然走 swipePct。
 *
 * 时长同样按比例放大：30% 还用 150ms 的话，手势速度是 18% 的 1.7 倍，
 * 抖音容易判成「快速轻扫」而不翻页。距离和时长一起放大，速度才一致。
 */
function swipeOnePct(dirn, pct, msBase, yBias) {
    pct = Math.max(8, Math.min(60, pct || 18));
    let ms = msBase || cfgNum("swipeMs", 150, 60, 900);
    let base = cfgNum("swipePct", 18, 8, 45);   // 只用来「按距离等比放大时长」，不吃 23% 的封顶
    if (base > 0 && Math.abs(pct - base) > 0.5) ms = Math.round(ms * pct / base);
    ms = Math.max(90, Math.min(900, ms));
    let dist = Math.floor(H * pct / 100);
    let sx = Math.floor(W * C.swipeMidX) + random(-Math.floor(W * C.swipeJitterX), Math.floor(W * C.swipeJitterX));
    let ex = sx + random(-Math.floor(W * 0.02), Math.floor(W * 0.02));
    // 【v31】起手点移至屏幕正中 (0.500W, 0.500H)，避开底部热卖商品卡（防误触展开）与评论/字幕区（防滑成滚评论）；
    //   【v15】yBias 保留用于首次滑空后微调起手高度（负值=略往上挪）。
    //   双方向统一从正中 yStart 落指：切下一间(dirn>0)向上拖至 yStart-dist，回上一间(dirn<0)向下拖至 yStart+dist，
    //   避免旧版反向滑从 0.20~0.32H 顶部横幅/贴片区落指。
    let yStart = Math.floor(H * (C.swipeStartY + (yBias || 0))) + random(-Math.floor(H * 0.012), Math.floor(H * 0.012));
    // 保证起手点留在纯净视频中区（避开顶部横幅 <=0.36H 与底部评论/商品卡 >=0.60H）
    yStart = Math.max(Math.floor(H * 0.36), Math.min(Math.floor(H * 0.60), yStart));
    let yEnd = (dirn > 0)
        ? Math.max(Math.floor(H * 0.10), yStart - dist)
        : Math.min(Math.floor(H * 0.88), yStart + dist);
    // 时长加 ±15% 抖动，避免每次手势一模一样被判定为脚本
    let d = Math.floor(ms * (0.85 + Math.random() * 0.30));
    try {
        swipe(sx, yStart, ex, yEnd, d);
    } catch (e) { }
    invalidateUiFastCaches();
}

function swipeOne(dirn) {
    // 距离按「屏幕高度百分比」算：手机 23%，模拟器 18%（再大就会滑出关注流）
    swipeOnePct(dirn, swipePctCfg());
}

// ==================== 5. 取帧与 OCR（帧复用 + 回收） ====================

let _frame = null;
let _frameAt = 0;

function getFrame(maxAge) {
    let age = maxAge || 800;
    let t = Date.now();
    if (_frame && (t - _frameAt) <= age) return _frame;
    if (_frame) { try { _frame.recycle(); } catch (e) { } _frame = null; }
    try { _frame = captureScreen(); } catch (e) { _frame = null; }
    _frameAt = Date.now();
    return _frame;
}

function dropFrame() {
    if (_frame) { try { _frame.recycle(); } catch (e) { } _frame = null; }
    _frameAt = 0;
    dropTitleCache();
    _liveInputCache.at = 0;
    _pinkBtnFrameCache.at = -1;
    _pinkBtnFrameCache.frameRef = null;
    _pinkBtnFrameCache.res = null;
    _joinBandFrameCache.at = -1;
    _joinBandFrameCache.frameRef = null;
    _joinBandFrameCache.res = null;
}

let ocrEngine = null;
let ocrName = "";

function initOcr() {
    try {
        if (typeof $ocr !== "undefined" && typeof $ocr.create === "function") {
            try {
                ocrEngine = $ocr.create({ models: "default" });
                ocrName = "$ocr";
                log("OCR 引擎: $ocr.create");
                return true;
            } catch (e) { }
        }
        if (typeof ocr !== "undefined") {
            try { ocr.mode = "mlkit"; } catch (e) { }
            if (ocr.mlkit && typeof ocr.mlkit.detect === "function") {
                ocrEngine = ocr.mlkit; ocrName = "mlkit";
                log("OCR 引擎: ML Kit");
                return true;
            }
            if (typeof ocr.detect === "function") {
                ocrEngine = ocr; ocrName = "ocr";
                log("OCR 引擎: 全局 ocr");
                return true;
            }
        }
    } catch (e) {
        log("OCR 初始化异常: " + e);
    }
    log("⚠ 未找到可用的 OCR 引擎");
    return false;
}

function detectRaw(img) {
    try {
        if (ocrEngine && typeof ocrEngine.detect === "function") return ocrEngine.detect(img);
        if (typeof ocr !== "undefined" && typeof ocr.detect === "function") return ocr.detect(img);
    } catch (e) { }
    return null;
}

function _parseOcrRaw(raw, L, T, Wd, Hd, sc) {
    let out = [];
    if (!raw || !raw.length) return out;
    for (let i = 0; i < raw.length; i++) {
        let it = raw[i];
        if (!it) continue;
        let txt = "";
        if (typeof it === "string") txt = it;
        else txt = it.text || it.label || "";
        if (!txt) continue;
        let cx = Math.floor(Wd / 2), cy = Math.floor(Hd / 2);
        let b = it.bounds || it.rect || null;
        if (b) {
            try {
                if (typeof b.centerX === "function") { cx = Math.floor(b.centerX() / sc); cy = Math.floor(b.centerY() / sc); }
                else if (typeof b.left === "number") { cx = Math.floor(((b.left + b.right) / 2) / sc); cy = Math.floor(((b.top + b.bottom) / 2) / sc); }
            } catch (e) { }
        }
        out.push({
            raw: String(txt),
            text: String(txt).replace(/\s+/g, ""),
            x: L + cx,
            y: T + cy
        });
    }
    return out;
}

function ocrRegion(l, t, w, h, scale) {
    let frame = getFrame();
    if (!frame) return [];
    let fw, fh;
    try { fw = frame.getWidth(); fh = frame.getHeight(); } catch (e) { return []; }
    let L = Math.max(0, Math.floor(l));
    let T = Math.max(0, Math.floor(t));
    let Wd = Math.floor(Math.min(w, fw - L));
    let Hd = Math.floor(Math.min(h, fh - T));
    if (Wd < 8 || Hd < 6) return [];

    let clip = null, scaled = null;
    try {
        clip = images.clip(frame, L, T, Wd, Hd);
        if (!clip) return [];
        let img = clip;
        let sc = 1.0;
        if (scale && scale > 1.05 && typeof images.scale === "function") {
            scaled = images.scale(clip, scale, scale);
            if (scaled) { img = scaled; sc = scale; }
        }
        return _parseOcrRaw(detectRaw(img), L, T, Wd, Hd, sc);
    } catch (e) {
    } finally {
        if (scaled) { try { scaled.recycle(); } catch (e) { } }
        if (clip) { try { clip.recycle(); } catch (e) { } }
    }
    return [];
}

function _regionMostlyBright(frame, L, T, Wd, Hd) {
    try {
        let bright = 0, tot = 0;
        let stepX = Math.max(4, Math.floor(Wd / 6));
        let stepY = Math.max(3, Math.floor(Hd / 4));
        for (let y = T + 2; y < T + Hd - 2; y += stepY) {
            for (let x = L + 2; x < L + Wd - 2; x += stepX) {
                let c = frame.pixel(x, y);
                if (!c) continue;
                tot++;
                let lum = 0.299 * colors.red(c) + 0.587 * colors.green(c) + 0.114 * colors.blue(c);
                if (lum >= 175) bright++;
            }
        }
        return tot > 0 && (bright / tot) >= 0.60;
    } catch (e) { }
    return false;
}

function ocrRegionContrast(l, t, w, h, scale, thresh, mode) {
    let frame = getFrame();
    if (!frame) return [];
    let fw, fh;
    try { fw = frame.getWidth(); fh = frame.getHeight(); } catch (e) { return []; }
    let L = Math.max(0, Math.floor(l));
    let T = Math.max(0, Math.floor(t));
    let Wd = Math.floor(Math.min(w, fw - L));
    let Hd = Math.floor(Math.min(h, fh - T));
    if (Wd < 8 || Hd < 6) return [];

    let thMode = mode || "AUTO";
    let useThresh = thresh;
    if (thMode === "AUTO") {
        // 双12新版弹窗倒计时为「浅粉白底+暗红数字」，用 BINARY 正向二值化得白底黑字；旧版「暗紫底+白字」用 BINARY_INV
        if (_regionMostlyBright(frame, L, T, Wd, Hd)) {
            thMode = "BINARY";
            useThresh = Math.max(162, thresh || 165);
        } else {
            thMode = "BINARY_INV";
        }
    }

    let clip = null, scaled = null, gray = null, inv = null;
    try {
        clip = images.clip(frame, L, T, Wd, Hd);
        if (!clip) return [];
        let img = clip;
        let sc = 1.0;
        if (scale && scale > 1.05 && typeof images.scale === "function") {
            scaled = images.scale(clip, scale, scale);
            if (scaled) { img = scaled; sc = scale; }
        }
        if (useThresh > 0 && typeof images.grayscale === "function" && typeof images.threshold === "function") {
            try {
                gray = images.grayscale(img);
                if (gray) {
                    inv = images.threshold(gray, useThresh, 255, thMode);
                    if (inv) img = inv;
                }
            } catch (eImg) { }
        }
        return _parseOcrRaw(detectRaw(img), L, T, Wd, Hd, sc);
    } catch (e) {
    } finally {
        if (inv) { try { inv.recycle(); } catch (e) { } }
        if (gray) { try { gray.recycle(); } catch (e) { } }
        if (scaled) { try { scaled.recycle(); } catch (e) { } }
        if (clip) { try { clip.recycle(); } catch (e) { } }
    }
    return [];
}

// ==================== 6. 文本工具 ====================

function fmtSec(sec) {
    let s = Math.max(0, Math.round(sec));
    let m = Math.floor(s / 60);
    let r = s % 60;
    return pad2(m) + ":" + pad2(r);
}

function parseSec(txt) {
    if (!txt) return 0;
    let rawStr = String(txt);
    // 【v30】排除「3分钟前 / 1小时前 / 2天前」这类图集/视频发布时间，防止被误当成 03:00 倒计时
    if (/(?:分钟前|小时前|天前|秒前|正在浏)/.test(rawStr)) return 0;
    let s = rawStr
        .replace(/[Oo〇○]/g, "0")
        .replace(/[lI|!]/g, "1")
        .replace(/：/g, ":")
        .replace(/\s+/g, "");
    // 只认冒号，避免把「11.11」「299.00」当成倒计时
    let m = s.match(/(\d{1,2}):(\d{2})/);
    if (m) {
        let mm = parseInt(m[1], 10), ss = parseInt(m[2], 10);
        if (mm <= 20 && ss < 60 && (mm * 60 + ss) >= 1) return mm * 60 + ss;
    }
    let m2 = s.match(/(\d{1,2})分(?:(\d{1,2})秒?)?/);
    if (m2) {
        let mm = parseInt(m2[1], 10);
        let ss = m2[2] ? parseInt(m2[2], 10) : 0;
        let v = mm * 60 + ss;
        if (mm <= 20 && ss < 60 && v >= 1) return v;
    }
    return 0;
}

function tagStateOf(txt) {
    let t = String(txt || "");
    if (t.indexOf("已参") !== -1 || t.indexOf("成功参") !== -1 || t.indexOf("参与成功") !== -1) return "joined";
    if (t.indexOf("待参") !== -1 || t.indexOf("去参与") !== -1 || t.indexOf("立即参与") !== -1) return "pending";
    return "";
}

function isCouponTag(txt) {
    let t = String(txt || "");
    if (t.indexOf("福袋") !== -1) return false;
    return t.indexOf("券") !== -1 || t.indexOf("红包") !== -1 || t.indexOf("优惠") !== -1 ||
        t.indexOf("满减") !== -1 || t.indexOf("折扣") !== -1 || t.indexOf("补贴") !== -1 ||
        t.indexOf("领") !== -1 || t.indexOf("购物金") !== -1;
}

function isSubLineBadgeText(raw) {
    let s = String(raw || "").replace(/\s+/g, "");
    if (!s) return true;
    if (/^\d{1,2}[:：]\d{2}$/.test(s) || /^\d+$/.test(s) || /^\d+(?:\.\d+)?[万wW]?\+?$/.test(s)) return true;
    if (/^(?:返回|返回上一页|关闭|退出|取消|[+＋]?关注|已关注|加关注|互关|关注主播|粉丝团|点亮粉丝|加入粉丝团|推荐|关注|精选|同城|商城|朋友|热点|经验|热门|直播|团购)$/.test(s)) return true;
    let badgeKws = ["抖音商城", "抖音旗舰", "抖音好物", "关注的店", "正在直播", "正在直", "直播中", "更多直播",
        "直播已结束", "请勿离开直播间", "直播间同价", "加入直播间", "直播列表", "我的直播",
        "口碑分", "月涨粉", "万人搜过", "店铺回购", "好评率", "服务保障", "运费险",
        "带货总榜", "带货榜", "小时榜", "人气榜", "热卖榜", "飙升榜", "品牌榜", "新星榜",
        "小黄车", "购物车", "优惠券", "领券", "讲解中", "猜你喜欢", "商品详情", "店铺主页"];
    for (let i = 0; i < badgeKws.length; i++) if (s.indexOf(badgeKws[i]) !== -1) return true;
    if (/(?:年老店|年小店|年店铺|回头客|\d+万件|人好评|人已购|人已买|人看过|人在线|人在看|人想买|人关注|人来过|件新品|款新品|件热卖|件好物|本场点赞|本场热卖|榜第\d+名?)/.test(s)) return true;
    if (/\d.*(?:好评|销量|口碑|赞|买|购|看|新品|老店|榜)/.test(s) && !/(?:旗舰店|专卖店|专营店|官方店|直营店|渔具店|钓具店|户外店|直播间|官旗号|官方号|号店)/.test(s)) return true;
    return false;
}

function isNoiseTitle(t) {
    let s = String(t || "").replace(/\s+/g, "");
    if (isSubLineBadgeText(s)) return true;
    if (isFeedWord(s)) return true;
    let hasRoomSuffix = /(?:旗舰店|专卖店|专营店|官方店|直营店|渔具店|钓具店|户外店|直播间|官旗号|官方号|小店|工作室|俱乐部)$/.test(s);
    if (!hasRoomSuffix && /(?:销量|口碑|好评|服务|回购|涨粉|搜过)/.test(s)) return true;
    return false;
}

function cleanName(raw) {
    let t = String(raw || "").replace(/\s+/g, "");
    let tc = {
        "戶": "户", "艦": "舰", "漁": "渔", "魚": "鱼", "網": "网",
        "專": "专", "賣": "卖", "營": "营", "釣": "钓", "東": "东",
        "風": "风", "雲": "云", "龍": "龙", "馬": "马", "鳥": "鸟",
        "開": "开", "關": "关", "門": "门", "樂": "乐", "業": "业",
        "發": "发", "國": "国", "會": "会", "時": "时", "線": "线",
        "號": "号", "頭": "头", "實": "实", "體": "体", "館": "馆",
        "選": "选", "棲": "栖", "領": "领", "寶": "宝", "貝": "贝",
        "萬": "万", "廣": "广", "場": "场", "廠": "厂", "華": "华",
        "優": "优", "質": "质", "團": "团", "購": "购", "禮": "礼",
        "裝": "装", "備": "备", "漢": "汉", "無": "无", "間": "间",
        "戰": "战", "將": "将", "飛": "飞", "極": "极", "嚴": "严",
        "總": "总"
    };
    let out = "";
    for (let i = 0; i < t.length; i++) {
        let ch = t.charAt(i);
        out += (tc[ch] || ch);
    }
    t = out;
    t = t.replace(/抖音商城双11|抖音商城双12|年终狂欢季|抖音商城|抖音旗舰|抖音好物|关注的店|互关|已关注|加关注|关注主播|正在直播|正在直|直播中|更多直播|口碑分|月涨粉|万人搜过|店铺回购|好评率|服务保障|运费险/g, "");
    t = t.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "");
    let m = t.match(/^(.*?(?:(?:官方)?(?:旗舰店|专卖店|专营店|官方店|直营店|品牌店|优选店|精品店|体验店|折扣店|集合店|渔具店|钓具店|户外店|号店|小店)(?:直播间)?|直播间|官旗号|官方号|旗舰号|钓具号|渔具号|工作室|俱乐部))/);
    if (m && m[1].length >= 3) return m[1];
    let m2 = t.match(/^(.*?(?:旗舰|专卖|专营))$/);
    if (m2 && m2[1].length >= 2) return m2[1] + "店";
    return t.slice(0, 14);
}

function _shopSuffixTag(c) {
    let s = String(c || "");
    if (/旗舰店直播间$/.test(s)) return "flagship_live";
    if (/旗舰店$/.test(s)) return "flagship";
    if (/(?:官旗号|官方旗舰号|官方号|旗舰号)$/.test(s)) return "official_hao";
    if (/专卖店$/.test(s)) return "exclusive";
    if (/专营店$/.test(s)) return "franchise";
    if (/官方店$/.test(s)) return "official_shop";
    if (/直营店$/.test(s)) return "direct_shop";
    if (/(?:渔具店|钓具店)$/.test(s)) return "tackle_shop";
    if (/户外店$/.test(s)) return "outdoor_shop";
    if (/直播间$/.test(s)) return "live_room";
    if (/号店$/.test(s)) return "num_shop";
    if (/小店$/.test(s)) return "small_shop";
    if (/工作室$/.test(s)) return "studio";
    if (/俱乐部$/.test(s)) return "club";
    if (/(?:钓具号|渔具号)$/.test(s)) return "tackle_hao";
    return "";
}

function _shopRoomNums(c) {
    let ms = String(c || "").match(/\d+|[一二三四五六七八九十]+(?=[号店厅馆间室区场])/g);
    return ms ? ms.join(",") : "";
}

function coreKey(s) {
    let t = String(s || "").replace(/(?:旗舰店直播间|旗舰店|专卖店|专营店|官方店|直营店|品牌店|优选店|精品店|体验店|折扣店|集合店|渔具店|钓具店|户外店|号店|小店|直播间|官旗号|官方号|旗舰号|钓具号|渔具号|工作室|俱乐部)$/, "");
    t = t.replace(/\s+/g, "");
    return t;
}

function sameShop(a, b) {
    let ca = cleanName(a), cb = cleanName(b);
    if (!ca || !cb) return false;
    if (ca === cb) return true;
    let outA = ca.indexOf("户外") !== -1;
    let outB = cb.indexOf("户外") !== -1;
    if (outA !== outB) return false;
    // 【v36】区分「官方」vs 非官方（例如：希望户外直播间 vs 希望户外官方直播间）；
    //   若未含「官方」的一侧出现了残缺单字「官」（OCR 漏「方」），仍允许匹配同一家。
    let offA = ca.indexOf("官方") !== -1;
    let offB = cb.indexOf("官方") !== -1;
    if (offA !== offB) {
        let brokenA = !offA && ca.indexOf("官") !== -1;
        let brokenB = !offB && cb.indexOf("官") !== -1;
        if (!brokenA && !brokenB) return false;
    }
    let sufA = _shopSuffixTag(ca), sufB = _shopSuffixTag(cb);
    if (sufA && sufB && sufA !== sufB) return false;
    let numA = _shopRoomNums(ca), numB = _shopRoomNums(cb);
    if (numA && numB && numA !== numB) return false;

    let ka = coreKey(ca), kb = coreKey(cb);
    if (ka.length >= 2 && kb.length >= 2 && ka === kb) {
        if (sufA && sufB) return true; // sufA === sufB 已由上方保证
        // 仅当两方均无后缀，或截断侧长度 >= 5（确为长名尾部缺失）时才算同店，防止 4 字独立房名误并入同名直播间
        if ((!sufA && !sufB) || Math.min(ca.length, cb.length) >= 5) return true;
    }
    // 仅在至少一侧无完整后缀且长度 >= 5（OCR 截断尾部）时允许前缀归并，绝不再跨店误合并完整同品牌房名
    if ((!sufA || !sufB) && Math.min(ca.length, cb.length) >= 5) {
        if (ca.indexOf(cb) === 0 || cb.indexOf(ca) === 0) return true;
    }
    return false;
}

function roomKey(name) {
    let c = cleanName(name);
    let suf = _shopSuffixTag(c);
    return coreKey(c) + (suf ? "@" + suf : "") + (c.indexOf("户外") !== -1 ? "@out" : "") + (c.indexOf("官方") !== -1 ? "@off" : "");
}

// ---------- 标题合法性 / 前台 App 判断（防止把 AutoJs 或别的 App 的文字当成房间） ----------

const UI_NOISE = ["巡查", "参数", "模式", "指定", "名单", "奖品", "过滤", "粉丝团", "看板",
    "设置", "启动", "停止", "保存", "统计", "清零", "窗口", "悬浮", "标签", "按钮", "输入", "日志",
    "正在直播", "直播中", "更多直播", "直播已结束", "请勿离开直播间", "直播间同价", "加入直播间", "直播列表", "我的直播", "开启直播",
    "商品", "信息", "评论", "礼物", "点赞", "分享",
    "好评", "销量", "口碑", "人气", "保障", "退货", "物流", "评分", "榜单", "总榜",
    "底价", "补贴", "领取", "优惠", "包邮", "运费险", "无理由"];

// 【v19】推荐流卡片/频道名。它们都是 2~4 个纯中文，正好绕过下面的「纯品牌名放行」，
//   实机里就是这样把「热点」「经验」写进 order 的（21:08:05 / 21:08:14 两条日志）。
//   命中即判「这不是店名」，宁可这一屏读不到标题，也不能造出假房间。
const FEED_WORDS = ["热点", "经验", "推荐", "关注", "精选", "热门", "同城", "朋友", "商城",
    "影视", "综艺", "游戏", "音乐", "生活", "美食", "旅行", "体育", "科技", "汽车", "亲子",
    "宠物", "颜值", "剧情", "搞笑", "二次元", "知识", "情感", "时尚", "舞蹈", "三农", "房产",
    "职场", "教育", "母婴", "家居", "摄影", "手工", "绘画", "科普", "法律", "军事", "财经",
    "数码", "健身", "美妆", "穿搭", "探店", "露营", "钓鱼", "广场", "直播", "首页", "我",
    // 【v22】直播间右侧/底部功能标签。实机 14:11:26 就是「团购」被 syncOrder 当成真房间
    //   写进 order 的（当时 syncOrder 不做任何校验），之后它被当第 3 间去报名、去赶开奖，
    //   白白耗掉 14:11~14:14 三分钟。这些都是 2~4 个纯中文，正好绕过「纯品牌名放行」。
    // 【v30】拦截图文/图集/合集/作品等推荐流卡片标签（防「图集」混入房间表）
    "图集", "图文", "合集", "作品", "动态", "视频", "专栏", "热榜",
    "添加好友", "编辑主页", "互关", "粉丝指数", "有更新", "有上新", "正在直播", "我的关注",
    "团购", "小黄车", "购物袋", "橱窗", "优惠券", "领券", "抢购", "秒杀", "预售", "专场",
    "榜单", "排行", "更多", "展开", "收起", "客服", "举报", "分享", "返回", "关闭", "退出"];

function isFeedWord(nm) {
    if (!nm) return false;
    for (let i = 0; i < FEED_WORDS.length; i++) {
        if (nm === FEED_WORDS[i]) return true;
    }
    return false;
}

/**
 * 【v23】「这不是店名，是直播间的标签/功能入口」。
 *
 * 实机两次：14:11:26 位置 3 的房间从「汉鼎户外旗舰店」变成「团购」，
 *   之后 3 分钟都在给一间不存在的房报名；22:42:56 标题读成「6年老店」，
 *   白耗 52 秒（还给了它一个 4 分钟的等袋窗口）。
 * 它们都出现在店名那一行附近，长度也像店名，isPlausibleTitle 的「含『店』字」规则
 *   正好放行了它们 —— 所以要单独列黑。
 *
 * 注意别写宽：长度 >8 的一律放过（真店名基本都比这长），
 *   黑名单只放「功能入口」和「年限/销量标签」两类，绝不写「旗舰 / 官方 / 专卖」这些真店名词。
 */
let lastJunkTitleLogAt = 0;
function isJunkTitleLabel(nm) {
    let s = cleanName(nm);
    if (!s) return true;
    if (isSubLineBadgeText(s)) return true;
    if (s.length > 12) return false;
    let hard = ["团购", "小黄车", "购物车", "优惠券", "领券", "讲解中", "直播中", "小时榜",
        "人气榜", "带货榜", "带货总榜", "热卖榜", "飙升榜", "猜你喜欢", "商品详情", "店铺主页",
        "更多直播", "请勿离开直播间", "直播已结束", "加入直播间", "直播间同价", "返回", "关闭", "退出"];
    for (let i = 0; i < hard.length; i++) if (s.indexOf(hard[i]) !== -1) return true;
    if (/(年老店|年小店|年店铺|回头客|万件|人好评|人已购|人已买|人看过|人在线|人在看|件新品|款新品|本场点赞)/.test(s)) return true;
    return false;
}

function getTargetKeywords() {
    let raw = String(storage.get("targetRoomsText", "") || "").trim();
    if (!raw) return [];
    let parts = raw.split(/[,，、;；\n\s]+/);
    let out = [];
    for (let i = 0; i < parts.length; i++) {
        let s = String(parts[i] || "").trim();
        if (s) out.push(s);
    }
    return out;
}

function hasTargetFilter() {
    return getTargetKeywords().length > 0;
}

function maxTargetCount() {
    let n = cfgNum("patrolMaxN", 2, 1, TARGET_MAX_LIMIT);
    let kws = getTargetKeywords();
    if (kws.length > n) return Math.min(TARGET_MAX_LIMIT, kws.length);
    return n;
}

function roomMatchesKeyword(roomName, kw) {
    let rn = String(roomName || "").trim();
    let rw = String(kw || "").trim();
    if (!rn || !rw) return false;
    let cn = cleanName(rn) || rn;
    let cw = cleanName(rw) || rw;
    if (sameShop(cn, cw)) return true;
    // 关键词里含「户外」或「官方」时严格区分，避免「汉鼎官方」误匹配「汉鼎户外」
    if (cw.indexOf("户外") !== -1 && cn.indexOf("户外") === -1) return false;
    if (cw.indexOf("官方") !== -1 && cn.indexOf("官方") === -1 && cn.indexOf("官") === -1) return false;
    if (cw.length >= 2 && cn.indexOf(cw) !== -1) return true;
    if (rw.length >= 2 && rn.indexOf(rw) !== -1) return true;
    return false;
}

function matchesAnyTargetKeyword(roomName) {
    let kws = getTargetKeywords();
    for (let i = 0; i < kws.length; i++) {
        if (roomMatchesKeyword(roomName, kws[i])) return true;
    }
    return false;
}

function isTargetSlot(room) {
    if (!room) return false;
    if (room.manualExclude) return false;
    if (room.manualTarget) return true;
    if (hasTargetFilter()) return matchesAnyTargetKeyword(room.name);
    return room.isTarget !== false;
}

function isActiveTarget(room) {
    return !!(room && !room.closed && isTargetSlot(room));
}

function targetOrderRooms() {
    let out = [];
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (r && isTargetSlot(r)) out.push(r);
    }
    return out;
}

function activeTargetRooms() {
    let out = [];
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (r && isActiveTarget(r)) out.push(r);
    }
    return out;
}

function activeTargetCount() {
    return activeTargetRooms().length;
}

function allTargetKeywordsMatched() {
    let kws = getTargetKeywords();
    if (!kws.length) return activeTargetCount() >= maxTargetCount();
    for (let i = 0; i < kws.length; i++) {
        let hit = false;
        for (let j = 0; j < order.length; j++) {
            let r = findRoomByName(order[j]);
            if (r && !r.closed && !r.manualExclude && roomMatchesKeyword(r.name, kws[i])) {
                hit = true;
                break;
            }
        }
        if (!hit) return false;
    }
    return true;
}

function missingTargetKeywords() {
    let kws = getTargetKeywords();
    let miss = [];
    for (let i = 0; i < kws.length; i++) {
        let hit = false;
        for (let j = 0; j < order.length; j++) {
            let r = findRoomByName(order[j]);
            if (r && !r.closed && !r.manualExclude && roomMatchesKeyword(r.name, kws[i])) {
                hit = true;
                break;
            }
        }
        if (!hit) miss.push(kws[i]);
    }
    return miss;
}

let _inTitleCheck = false;
function isPlausibleTitle(nm) {
    if (!nm) return false;
    if (nm.length < 2 || nm.length > 18) return false;
    if (/^\d+$/.test(nm)) return false;
    if (isJunkTitleLabel(nm)) return false;   // 【v23】「6年老店 / 团购 / 2件新品 / 半年42万人已买」等先挡掉
    if (isFeedWord(nm)) return false;
    for (let i = 0; i < UI_NOISE.length; i++) {
        if (nm.indexOf(UI_NOISE[i]) !== -1) return false;
    }
    if (matchesAnyTargetKeyword(nm)) return true;
    if (findRoomByName(nm)) return true;
    let kws = ["店", "旗舰", "官方", "户外", "专卖", "专营", "渔具", "钓具", "品牌", "专柜",
        "商城", "直播", "官旗", "直营", "严选", "甄选", "优选", "工作室", "俱乐部", "垂钓", "路亚"];
    for (let i = 0; i < kws.length; i++) {
        if (nm.indexOf(kws[i]) !== -1) return true;
    }
    // 允许普通主播昵称（优先零 OCR 底栏判定，避免 liveRoomUiHit 递归调用 readTitle 栈溢出）
    if (/^[\u4e00-\u9fa5A-Za-z0-9]{2,16}$/.test(nm)) {
        if (typeof hasLiveInputQuick === "function" && hasLiveInputQuick() && nm.length <= 10) return true;
        if (!_inTitleCheck && typeof feedUiHit === "function" && !feedUiHit(false)) {
            if (nm.length <= 4) return true;
            _inTitleCheck = true;
            try { if (typeof liveRoomUiHit === "function" && liveRoomUiHit()) return true; } finally { _inTitleCheck = false; }
        }
        if (typeof titleRejectLog === "function") titleRejectLog(nm);
        return false;
    }
    return false;
}

// 被拒的短名字只在日志里留痕（同一串 30 秒最多一条，别把日志刷满）
let lastTitleRejectAt = 0, lastTitleRejectTxt = "";
function titleRejectLog(nm) {
    let now = Date.now();
    if (nm === lastTitleRejectTxt && now - lastTitleRejectAt < 30000) return;
    lastTitleRejectAt = now;
    lastTitleRejectTxt = nm;
    log("⚠ 读到「" + nm + "」但不像店名（2~4 字纯中文且不在已知房间表里）→ 丢弃，不当房间名");
}

function isDouyinForeground() {
    let p = "";
    try { p = currentPackage(); } catch (e) { return true; }
    if (!p) return true;
    if (p.indexOf("aweme") !== -1 || p.indexOf("douyin") !== -1) return true;
    return false;
}

function shortName(n) {
    let c = cleanName(n);
    if (c.length > 5) c = c.slice(0, 5);
    return c;
}

// 【v36】窄窗搭配 6sp 小字体恢复显示完整清洁店名（最多 10 字），一眼看清全名不混淆
function dispName(n) {
    let c = cleanName(n);
    if (c.length > 10) c = c.slice(0, 10);
    return c;
}

// ==================== 7. 左上角福袋识别（含券排除） ====================

const STRUCT_KWS = ["一键发表评论", "后开奖", "立即参与", "去完成", "任务已完成",
    "请勿离开直播间", "福袋奖品", "超级福袋", "参与任务抽奖", "抽奖任务已完成"];

// 把“倒计时/待参与”文字的 Y 换成福袋肚子中心的 Y（并限制在图标区域内，
// 避免点到上面那行“服务保障/户外装备推荐榜”）
function iconY(textY) {
    let y = Math.floor(textY - H * C.iconOffsetY);
    let lo = Math.floor(H * (C.iconY1 + 0.004));
    let hi = Math.floor(H * (C.iconY2 - 0.008));
    return Math.max(lo, Math.min(hi, y));
}

/**
 * 双12红袋 + 粉紫旧袋双模判据 vs 双12大促红色底图：
 *   1) 新版双12超级福袋：主袋呈亮珊瑚朱红（r>=220, g=20..125, b<=105, g>=b-8, 且排除橙券 g>=75 && g-b>=52），
 *      内部自带奶白丝带/蝴蝶结高光（r>=228, g>=195, b>=170, 占比>=7.5%）；
 *   2) 粉紫旧袋：呈粉紫（r>=165, b>=118, g<=r-32, b>=g+15, r-b<=86）；
 *   3) 排除两类背景噪音：深红横幅（r<=219 且 g<=24, b<=30）与玫红底图（b>=g+16 且 r-b>86）；
 *   4) 排除橙券：g>=78 且 g-b>=52，深橙底边也不再误判为红袋。
 */
function isBagPurple(r, g, b) {
    return r >= 165 && b >= 118 && g <= r - 32 && b >= g + 15 && (r - b) <= 86;
}

function isBagHighlight(r, g, b) {
    return r >= 216 && g >= 178 && b >= 204;
}

function isBagPink(r, g, b) {
    return r >= 168 && b >= 108 && g <= r - 38 && b >= g - 30 && (r - g) >= 40;
}

function isBagD12Red(r, g, b) {
    return r >= 220 && g >= 20 && g <= 125 && b <= 105 &&
        (r - g) >= 110 && (r - b) >= 125 && (g - b) >= -8 &&
        !(g >= 75 && (g - b) >= 52);
}

function isBagD12Highlight(r, g, b) {
    return r >= 228 && g >= 195 && b >= 170;
}

function isD12BgRose(r, g, b) {
    return r >= 175 && b >= 55 && g <= r - 55 && b >= g + 16;
}

function isD12DarkRedBg(r, g, b) {
    return r >= 110 && r <= 219 && g <= 24 && b <= 30;
}

function isCouponOrange(r, g, b) {
    return r >= 180 && g >= 78 && g <= 210 && b <= 122 && (r - b) >= 85 && (g - b) >= 52;
}

// 在 (cx,cy) 为中心、±hw/±hh 的框里采样，兼容双12红袋与粉紫旧袋，返回主占比/高光/噪点/橙券占比
function pinkDensity(f, cx, cy, hw, hh) {
    let pur = 0, d12 = 0, crim = 0, crimD12 = 0, hiPur = 0, hiD12 = 0, org = 0, darkBg = 0, tot = 0;
    let sx = Math.max(4, Math.floor(hw / 4));
    let sy = Math.max(4, Math.floor(hh / 4));
    for (let dy = -hh; dy <= hh; dy += sy) {
        for (let dx = -hw; dx <= hw; dx += sx) {
            let x = cx + dx, y = cy + dy;
            if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
            let c = null;
            try { c = f.pixel(x, y); } catch (e) { continue; }
            if (!c) continue;
            let r = colors.red(c), g = colors.green(c), b = colors.blue(c);
            tot++;
            if (isBagPurple(r, g, b)) pur++;
            else if (isBagD12Red(r, g, b)) d12++;
            else if (isCouponOrange(r, g, b)) org++;
            else if (isBagPink(r, g, b)) crim++;
            if (isD12BgRose(r, g, b)) crimD12++;
            if (isD12DarkRedBg(r, g, b)) darkBg++;
            if (isBagHighlight(r, g, b)) hiPur++;
            if (isBagD12Highlight(r, g, b)) hiD12++;
        }
    }
    if (tot < 20) return { ratio: 0, pur: 0, d12: 0, mode: "d12", crim: 0, hi: 0, org: 0, darkBg: 0 };
    let purR = pur / tot;
    let d12R = d12 / tot;
    let isD12 = (d12R > purR);
    return {
        ratio: isD12 ? d12R : purR,
        pur: purR,
        d12: d12R,
        mode: isD12 ? "d12" : "pur",
        crim: isD12 ? (crimD12 / tot) : (crim / tot),
        hi: isD12 ? (hiD12 / tot) : (hiPur / tot),
        org: org / tot,
        darkBg: darkBg / tot
    };
}

function isValidBagDensity(d) {
    if (!d || d.ratio < C.bagPinkMin) return false;
    if (d.org > d.ratio) return false;
    if (d.mode === "d12") {
        if ((d.hi || 0) < 0.075) return false;
        if (d.crim > d.ratio * 0.95) return false;
        if ((d.darkBg || 0) > d.ratio * 2.5 && d.ratio < 0.20) return false;
        return true;
    }
    if (d.crim > d.ratio * 1.15 && d.ratio < 0.25) return false;
    return true;
}

function bagPillWhiteDensity(f, cx, cy) {
    let pw = 0, pt = 0;
    let pyCenter = Math.min(H - 4, cy + Math.floor(H * 0.020));
    let hwP = Math.floor(W * 0.032);
    let sxP = Math.max(3, Math.floor(hwP / 6));
    let syP = Math.max(2, Math.floor(H * 0.002));
    for (let dy = -Math.floor(H * 0.005); dy <= Math.floor(H * 0.005); dy += syP) {
        for (let dx = -hwP; dx <= hwP; dx += sxP) {
            let xx = cx + dx, yy = pyCenter + dy;
            if (xx < 1 || yy < 1 || xx >= W - 1 || yy >= H - 1) continue;
            let c = null;
            try { c = f.pixel(xx, yy); } catch (e) { continue; }
            if (!c) continue;
            pt++;
            if (colors.red(c) >= 215 && colors.green(c) >= 215 && colors.blue(c) >= 215) pw++;
        }
    }
    return pt > 0 ? (pw / pt) : 0;
}

function isClassicBagSlotX(x) {
    let p = x / W;
    return (p >= 0.045 && p <= 0.115) || (p >= 0.155 && p <= 0.235) || (p >= 0.275 && p <= 0.410);
}

function scoreBagCandidate(f, x, y, d) {
    if (!isValidBagDensity(d)) return -1;
    let yTopBag = Math.floor(H * 0.172);
    let yBotBag = Math.floor(H * 0.212);
    let yLowFoot = Math.floor(H * 0.215);
    let yDeep = Math.floor(H * C.iconYDeep);
    let yRow2Min = Math.floor(H * 0.246);
    let coreX = Math.floor(W * C.scanXCore);
    if (y > yLowFoot && (d.ratio < 0.175 || d.crim > 0.07 || d.hi < 0.070)) return -1;
    if (y > yLowFoot && x > Math.floor(W * 0.250)) return -1;
    if (y > yDeep && (x > Math.floor(W * 0.240) || y < yRow2Min || d.ratio < 0.180 || d.crim > 0.05 || d.org > 0.015 || d.hi < 0.065)) return -1;
    if (x > Math.floor(W * 0.250)) {
        if (d.ratio < 0.175 || d.org > 0.015 || d.crim > 0.07 || d.hi < 0.085) return -1;
    }
    if (x > coreX && (d.ratio < 0.175 || d.org > 0.015)) return -1;
    let pw = bagPillWhiteDensity(f, x, y);
    if ((x > Math.floor(W * 0.250) || y > yLowFoot) && d.hi < 0.070) return -1;

    let inBagRow = (y >= yTopBag && y <= yBotBag);
    let yCenterDist = Math.abs(y - Math.floor(H * 0.193)) / Math.max(1, H * 0.03);
    let slotBonus = (inBagRow && isClassicBagSlotX(x)) ? 0.025 : 0;
    return d.ratio - d.crim * 0.7 - d.org * 0.8 +
        Math.min(0.14, (d.hi || 0) * 0.8) + Math.min(0.06, pw * 0.35) +
        (inBagRow ? (0.10 + Math.max(0, 0.024 - yCenterDist * 0.018)) : -0.08) + slotBonus;
}

// 误命中缓存：同一个位置连续 5 次「弹出的是别的东西」，才在 3 分钟内不再考虑它。
// （只失败 1~4 次时不屏蔽：网慢、弹窗没弹出来也会失败，屏蔽会误伤真福袋）
let BAD_ICON_XS = [];
// 【v18 B】「倒计时下方是橙色块」这条日志每 15 秒最多一条：
//   findFudai 在等袋循环里每 480ms 跑一次，不节流会把日志刷满。
let lastOrangeRejectLogAt = 0;
// 【v23】同上：「有洋红块但下方没字」也要节流
let lastPinkNoTextLogAt = 0;
function isBadIconX(x, y) {
    let now = Date.now();
    let yDeep = Math.floor(H * C.iconYDeep);
    for (let i = BAD_ICON_XS.length - 1; i >= 0; i--) {
        let e = BAD_ICON_XS[i];
        let ttl = (e.y > yDeep) ? 120000 : 180000;
        if (now - e.t > ttl) { BAD_ICON_XS.splice(i, 1); continue; }
        let lim = (e.y > yDeep && e.noPopup) ? 2 : 5;
        if (e.n >= lim && Math.abs(e.x - x) < W * 0.05) {
            if (!(e.y > 0 && y > 0) || Math.abs(e.y - y) < H * 0.025) return true;
        }
    }
    return false;
}
function noteIconFail(x, y, isNoPopup) {
    if (!x || x <= 0) return;
    let now = Date.now();
    let yy = (typeof y === "number" && y > 0) ? y : 0;
    let yDeep = Math.floor(H * C.iconYDeep);
    let ttl = (yy > yDeep) ? 120000 : 180000;
    for (let i = 0; i < BAD_ICON_XS.length; i++) {
        let e = BAD_ICON_XS[i];
        let sameY = (!yy || !e.y || Math.abs(e.y - yy) < H * 0.025);
        if (Math.abs(e.x - x) < W * 0.05 && sameY && now - e.t < ttl) {
            e.n = (e.n || 1) + 1;
            e.t = now;
            if (isNoPopup) e.noPopup = true;
            let lim = (yy > yDeep && e.noPopup) ? 2 : 5;
            if (e.n === lim) {
                log("位置 x=" + Math.round(x / W * 100) + "%" + (yy ? " y=" + Math.round(yy / H * 100) + "%" : "") +
                    " 连续 " + lim + " 次未开出福袋，" + Math.round(ttl / 60000) + " 分钟内忽略它");
            }
            return;
        }
    }
    BAD_ICON_XS.push({ x: x, y: yy, t: now, n: 1, noPopup: !!isNoPopup });
    if (BAD_ICON_XS.length > 10) BAD_ICON_XS.shift();
}

/**
 * 【移植 v1-c + 双12】原生 C++ findMultiColors 双12红袋 + 粉紫袋身模板 + 主判据找袋。
 *   - 坐标按 1080×1920 标定，运行时按 W/1080, H/1920 自动等比缩放；
 *   - 先用 C++/Java findMultiColors 在核心行(0.155~0.224H)秒定位(3~10ms)，再做单点密度/高光/低橙校验；
 *   - 兜底才走修复了「纯白高光误触」的分带网格扫描。
 */
const BAG_MC_TPLS = [
    // 双12超级福袋（亮珊瑚红袋体 + 奶白丝带蝴蝶结）
    { first: "#FF2606", offsets: [[4, 4, "#FF2001"], [-19, 11, "#FFE2E8"], [-45, 22, "#FF4422"], [-22, 34, "#FFFFF1"]], th: 52, cdx: -13, cdy: 15 },
    { first: "#FF4224", offsets: [[41, -22, "#FF2606"], [-7, 7, "#FF3014"], [22, 7, "#FFF8EC"]], th: 52, cdx: 32, cdy: -7 },
    // 常规粉紫超级福袋（兼容保留）
    { first: "#F264C3", offsets: [[6, 4, "#EB58B8"], [-5, 6, "#F778CE"], [0, -6, "#FF9CE0"]], th: 40, cdx: 0, cdy: 6 },
    { first: "#F788D8", offsets: [[5, 4, "#EE6AC8"], [-4, 5, "#FCA2E4"], [0, -5, "#FFB8EC"]], th: 40, cdx: 0, cdy: 6 }
];

function _scaleMcOffsets(offsets) {
    let sx = (W > 0 ? W : 1080) / 1080.0;
    let sy = (H > 0 ? H : 1920) / 1920.0;
    let out = [];
    for (let i = 0; i < offsets.length; i++) {
        let o = offsets[i];
        let ox = o[0] === 0 ? 0 : (o[0] > 0 ? Math.max(1, Math.round(o[0] * sx)) : Math.min(-1, Math.round(o[0] * sx)));
        let oy = o[1] === 0 ? 0 : (o[1] > 0 ? Math.max(1, Math.round(o[1] * sy)) : Math.min(-1, Math.round(o[1] * sy)));
        out.push([ox, oy, o[2]]);
    }
    return out;
}

function findBagByMultiColor(f, lo, hi, yTop, yBot, halfW, halfH) {
    if (!f || !storage.get("colorIconDetect", true)) return null;
    if (typeof images === "undefined" || typeof images.findMultiColors !== "function") return null;
    let rw = hi - lo;
    let rh = yBot - yTop;
    if (rw < 16 || rh < 12) return null;
    let best = null;
    let minShift = Math.max(16, Math.floor(W * 0.045));
    let sx = (W > 0 ? W : 1080) / 1080.0;
    let sy = (H > 0 ? H : 1920) / 1920.0;
    for (let ti = 0; ti < BAG_MC_TPLS.length; ti++) {
        let tpl = BAG_MC_TPLS[ti];
        let sOffs = _scaleMcOffsets(tpl.offsets);
        let cdx = Math.round((tpl.cdx || 0) * sx);
        let cdy = Math.round((tpl.cdy !== undefined ? tpl.cdy : 6) * sy);
        let scanX = lo;
        for (let shift = 0; shift < 3 && scanX < hi - 8; shift++) {
            let pt = null;
            try {
                pt = images.findMultiColors(f, tpl.first, sOffs, {
                    region: [scanX, yTop, hi - scanX, rh],
                    threshold: tpl.th
                });
            } catch (e) { break; }
            if (!pt) break;
            let cx = Math.max(lo + halfW, Math.min(hi - halfW, Math.floor(pt.x + cdx)));
            let cy = Math.max(Math.floor(H * C.iconY1) + halfH,
                Math.min(Math.floor(H * C.iconY2) - halfH, Math.floor(pt.y + cdy)));
            if (!isBadIconX(cx, cy)) {
                let d = pinkDensity(f, cx, cy, halfW, halfH);
                let sc = scoreBagCandidate(f, cx, cy, d);
                if (sc >= 0 && (!best || sc > best.score)) {
                    best = { x: cx, y: cy, ratio: d.ratio, org: d.org, mode: d.mode, score: sc };
                    if (best.score >= 0.24 && best.ratio >= 0.145 && best.org <= 0.025) return best;
                }
            }
            scanX = pt.x + minShift;
        }
    }
    return best;
}

function findBagIcon(minX, maxX) {
    let f = getFrame();
    if (!f) return null;
    let halfW = Math.floor(W * 0.040);
    let halfH = Math.floor(H * 0.021);
    let loRaw = Math.max(Math.floor(W * 0.012), minX || 0);
    let hiRaw = Math.floor(W * C.scanXMax);
    if (maxX && maxX > 0) hiRaw = Math.min(hiRaw, maxX);
    let x1 = loRaw + halfW;
    let x2 = hiRaw - halfW;
    let y1 = Math.floor(H * C.iconY1) + halfH;
    let y2 = Math.floor(H * C.iconY2) - halfH;
    if (x2 <= x1 || y2 <= y1) return null;

    let yCoreTop = Math.floor(H * 0.155);
    let yCoreBot = Math.floor(H * 0.224);
    let yBotFast = Math.floor(H * 0.218);

    // 1) 原生多点找色极速主通道（优先常规首行 0.155~0.224H，约 5~12ms）
    let best = findBagByMultiColor(f, loRaw, hiRaw, yCoreTop, yCoreBot, halfW, halfH);
    if (!best || best.score < 0.20) {
        let mc2 = findBagByMultiColor(f, loRaw, hiRaw, yCoreBot, Math.floor(H * 0.315), halfW, halfH);
        if (mc2 && (!best || mc2.score > best.score)) best = mc2;
    }

    // 2) 兜底：修复白字高光误触发的分带网格密度扫描（同步兼容双12红袋与粉紫旧袋）
    if (!best || best.score < 0.20) {
        let stepX = Math.max(5, Math.floor(halfW / 5));
        let stepY = Math.max(5, Math.floor(halfH / 5));
        let yMain1 = Math.max(y1, Math.floor(H * 0.160));
        let yMain2 = Math.min(y2, Math.floor(H * 0.220));
        let _scanBandY = function (ya, yb) {
            for (let y = ya; y <= yb; y += stepY) {
                for (let x = x1; x <= x2; x += stepX) {
                    if (isBadIconX(x, y)) continue;
                    let c = null;
                    try { c = f.pixel(x, y); } catch (e) { continue; }
                    if (!c) continue;
                    let cr = colors.red(c), cg = colors.green(c), cb = colors.blue(c);
                    let isP = isBagPurple(cr, cg, cb);
                    let isR = !isP && isBagD12Red(cr, cg, cb);
                    let isTintHi = !isP && !isR && isBagHighlight(cr, cg, cb) && (cr - cg) >= 12 && (cb - cg) >= 10;
                    if (!isP && !isR && !isTintHi) continue;
                    let d = pinkDensity(f, x, y, halfW, halfH);
                    let sc = scoreBagCandidate(f, x, y, d);
                    if (sc < 0) continue;
                    if (!best || sc > best.score) best = { x: x, y: y, ratio: d.ratio, org: d.org, mode: d.mode, score: sc };
                }
            }
        };
        if (yMain2 >= yMain1) _scanBandY(yMain1, yMain2);
        if (!best || best.score < 0.24) {
            if (y1 < yMain1) _scanBandY(y1, Math.min(yMain1 - stepY, y2));
            if (y2 > yMain2) _scanBandY(Math.max(yMain2 + stepY, y1), y2);
        }
    }
    if (!best) return null;
    let fastConfirmed = (best.ratio >= 0.145 && (best.org || 0) <= 0.025 &&
        best.y <= yBotFast && best.x <= Math.floor(W * 0.440));
    return {
        x: best.x, y: best.y, remainSec: 0, pillSec: 0,
        tag: (best.mode === "d12" ? "双12红袋" : "粉紫图标"),
        state: "", src: "icon", iconRatio: best.ratio, org: best.org || 0,
        score: best.score, fastConfirmed: fastConfirmed
    };
}

/**
 * 图标旁边的小窗 OCR：只读袋身正下方那一小块，拿「待参与/已参与」和粗时间。
 * 只读这一小块而不是整条带，是因为整条带里还有「会员 14:54」「双11倒计时」这种 MM:SS。
 * 读不到文字也没关系 —— 只有图标也能开弹窗，弹窗里的「后开奖」才是准时间。
 */
function readTagNearIcon(icon) {
    if (!icon || icon.x <= 0) return null;
    // 【v29】窗宽从 0.15W→0.18W、高 0.054→0.062H，缩放 2.4→2.0（加快 OCR 并完整包住暗底胶囊时间）
    let w = Math.floor(W * 0.180);
    let x = Math.max(0, icon.x - Math.floor(w * 0.48));
    if (x + w > W) w = W - x;
    let h = Math.floor(H * 0.062);
    let y = Math.max(0, icon.y - Math.floor(H * 0.004));
    if (y + h > H || w < 40) return null;
    let items = [];
    try { items = ocrRegion(x, y, w, h, 2.0); } catch (e) { return null; }
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text || "";
        if (!t || isCouponTag(t)) continue;
        let sec = parseSec(items[i].raw || t);
        if (sec >= 1 && sec <= 1800) return { remainSec: sec, tag: t, state: tagStateOf(t) };
        let st = tagStateOf(t);
        if (st) return { remainSec: 0, tag: t, state: st };
        if (t.indexOf("福袋") !== -1) return { remainSec: 0, tag: t, state: "" };
    }
    return null;
}

// 某个坐标正上方是不是福袋袋身（用于给文字命中做复核）
function pinkNear(x, y) {
    let f = getFrame(400);
    if (!f) return false;
    let d = pinkDensity(f, Math.floor(x), Math.floor(y),
        Math.floor(W * C.bagBoxW / 2), Math.floor(H * C.bagBoxH / 2));
    return isValidBagDensity(d);
}

let lastBagNodeScanAt = 0;
function findBagNodeFast(lo, y1, xMax, y2) {
    let re = /.*(?:\d{1,2}\s*[:：]\s*\d{2}|待参与|已参与|去参与|立即参与|超级福袋).*/;
    let node = null;
    if (Date.now() - lastBagNodeScanAt < 480) return null;
    lastBagNodeScanAt = Date.now();
    try {
        node = descMatches(re).boundsInside(lo, y1, xMax, y2).findOnce();
        if (!node) node = textMatches(re).boundsInside(lo, y1, xMax, y2).findOnce();
    } catch (e) { }
    if (!node) return null;
    let txt = "";
    try { txt = (node.desc() || "") + (node.text() || ""); } catch (e) { }
    if (!txt || isCouponTag(txt)) return null;
    let sec = parseSec(txt);
    let st = tagStateOf(txt);
    let hasBagWord = (txt.indexOf("福袋") !== -1);
    if (sec < 1 && !st && !hasBagWord) return null;
    let b = null;
    try { b = node.bounds(); } catch (e) { return null; }
    if (!b) return null;
    let cx = b.centerX();
    let cy = iconY(b.centerY());
    if (isBadIconX(cx, cy)) return null;
    if (!hasBagWord && !hasPinkIcon(cx, cy)) return null;
    return {
        x: cx, y: cy,
        remainSec: sec, pillSec: sec,
        tag: txt.slice(0, 12), state: st,
        src: "node", iconRatio: C.bagPinkMin, org: 0,
        fastConfirmed: true
    };
}

function findFudai(light, minX, preIcon) {
    let lo = minX || 0;
    let y1 = Math.floor(H * C.iconY1);
    let y2 = Math.floor(H * C.iconY2);
    let xMax = Math.floor(W * C.scanXMax);

    // 1) 【移植 v1-c】无障碍节点优先（限频 480ms，拿到坐标+胶囊秒数/状态即秒退）
    if (!preIcon) {
        let nf = findBagNodeFast(lo, y1, xMax, y2);
        if (nf) return nf;
    }

    // 2) 【主判据】原生多点找色 + 修复版像素袋身（核心区零 OCR 秒出）
    let icon = (preIcon && preIcon.x > 0) ? preIcon : findBagIcon(lo);
    if (icon) {
        icon.remainSec = icon.remainSec || 0;
        icon.pillSec = icon.pillSec || 0;
        icon.state = icon.state || "";
        // 扩展区（0.322~0.470W）或下方横幅带（>0.236H）：高密低橙直放行，否则补读袋下小窗文字并带回秒数/状态
        if (icon.x > W * C.scanXCore || icon.y > H * C.iconYDeep) {
            let coreAccept = (icon.iconRatio || 0) >= (icon.y > H * C.iconYDeep ? 0.185 : 0.175) &&
                (icon.org || 0) <= 0.015 && !(icon.x > W * C.scanXCore && icon.y > H * 0.215);
            let strongDualSlot = (icon.x > W * C.scanXCore && icon.y <= H * 0.215 &&
                (icon.score || 0) >= 0.35 && (icon.iconRatio || 0) >= 0.165 && (icon.org || 0) <= 0.030);
            if (coreAccept || strongDualSlot) {
                icon.src = icon.x > W * C.scanXCore ? "iconHigh" : "icon";
                return icon;
            }
            let tag = readTagNearIcon(icon);
            if (tag) {
                icon.remainSec = tag.remainSec || 0;
                icon.pillSec = tag.remainSec || 0;
                icon.state = tag.state || "";
                icon.tag = tag.tag || icon.tag;
                icon.src = "icon+tag";
                return icon;
            }
            if (Date.now() - lastPinkNoTextLogAt > 15000) {
                lastPinkNoTextLogAt = Date.now();
                log("[福袋] x=" + Math.round(icon.x / W * 100) + "% y=" + Math.round(icon.y / H * 100) +
                    "% 附近洋红偏弱(" + (icon.iconRatio || 0).toFixed(2) + ")且下方无字，先不当福袋");
            }
        } else {
            return icon;
        }
    }

    // 刚换房 1.2 秒内禁止走「无洋红的纯文字兜底」（防止刚渲染出来的券倒计时被误点）
    let settleHold = cfgNum("enterSettleMs", 1200, 0, 3000);
    if (settleHold > 0 && lastNavAt > 0 && (Date.now() - lastNavAt) < Math.min(settleHold, 1500)) {
        return null;
    }

    // 3) 【移植 v1-c】胶囊窄带分段 2.2x 微距 OCR（先扫左侧 A 槽命中即早退，再扫右侧 B 槽，保留 remainSec/state）
    let bandDefs = [
        [Math.max(lo, Math.floor(W * 0.010)), Math.floor(H * C.pillY),
            Math.max(24, Math.floor(W * 0.230) - Math.max(lo, Math.floor(W * 0.010))), Math.floor(H * C.pillH)],
        [Math.max(lo, Math.floor(W * 0.195)), Math.floor(H * C.pillY),
            Math.max(24, xMax - Math.max(lo, Math.floor(W * 0.195))), Math.floor(H * C.pillH)]
    ];
    if (!light) {
        bandDefs.push([Math.max(lo, Math.floor(W * C.slotA_L)), Math.floor(H * C.pillY2),
            Math.max(24, Math.floor(W * 0.240) - Math.max(lo, Math.floor(W * C.slotA_L))), Math.floor(H * C.pillH2)]);
    }
    let pinkCount = [];
    let tagCand = [];
    let otherCount = [];
    for (let bi = 0; bi < bandDefs.length; bi++) {
        let L0 = bandDefs[bi][0], T0 = bandDefs[bi][1], W0 = bandDefs[bi][2], H0 = bandDefs[bi][3];
        if (W0 < 24 || H0 < 12) continue;
        let items = ocrRegion(L0, T0, W0, H0, 2.2);
        for (let i = 0; i < items.length; i++) {
            let it = items[i];
            if (it.x < lo || it.x > xMax) continue;
            if (isCouponTag(it.text)) continue;
            let st0 = tagStateOf(it.text);
            let sec = parseSec(it.raw || it.text);
            if (sec >= 1 && sec <= 1800) {
                let cy = iconY(it.y);
                let c = {
                    x: it.x, y: cy,
                    remainSec: sec, pillSec: sec, tag: it.text || "有袋(胶囊)", state: st0, src: "pill"
                };
                if (hasPinkIcon(it.x, cy)) {
                    c.fastConfirmed = true;
                    pinkCount.push(c);
                } else {
                    let dd = iconDensityAt(it.x, cy);
                    if (looksCouponOrange(dd)) {
                        if (Date.now() - lastOrangeRejectLogAt > 15000) {
                            lastOrangeRejectLogAt = Date.now();
                            log("[福袋] x=" + Math.round(it.x / W * 100) +
                                "% 的倒计时下方是橙色块（券/券包），不当福袋");
                        }
                    } else if (dd.ratio >= C.bagPinkMin * 0.7 &&
                        (dd.mode !== "d12" || ((dd.hi || 0) >= 0.05 && dd.crim <= dd.ratio * 1.1))) {
                        otherCount.push(c);
                    }
                }
                continue;
            }
            if (st0 || it.text.indexOf("福袋") !== -1) {
                tagCand.push({
                    x: it.x, y: iconY(it.y),
                    remainSec: 0, pillSec: 0,
                    tag: "有袋(" + it.text.slice(0, 4) + ")", state: st0, src: st0 ? "pillTag" : "pillWord"
                });
            }
        }
        if (pinkCount.length > 0) return pinkCount[0];
    }
    if (pinkCount.length > 0) return pinkCount[0];
    if (tagCand.length > 0) return tagCand[0];
    if (otherCount.length > 0) return otherCount[0];
    if (light) return null;

    // 4) 常规高度带 1.0x OCR 兜底（同样要求脚下非橙且有基本粉占比，并保留秒数/状态线索）
    let items3 = ocrRegion(Math.max(0, lo), y1, Math.min(W, xMax - lo), y2 - y1, 1.0);
    for (let i = 0; i < items3.length; i++) {
        let it = items3[i];
        if (it.x < lo) continue;
        if (isCouponTag(it.text)) continue;
        let st = tagStateOf(it.text);
        if (st || it.text.indexOf("福袋") !== -1) {
            return { x: it.x, y: iconY(it.y), remainSec: 0, pillSec: 0, tag: "有袋(" + it.text.slice(0, 4) + ")", state: st, src: "bandTag" };
        }
        let sec = parseSec(it.raw || it.text);
        if (sec >= 1 && sec <= 1800) {
            let cy4 = iconY(it.y);
            let dd4 = iconDensityAt(it.x, cy4);
            if (looksCouponOrange(dd4) || dd4.ratio < C.bagPinkMin * 0.7) continue;
            return { x: it.x, y: cy4, remainSec: sec, pillSec: sec, tag: "有袋(带)", state: st, src: "band" };
        }
    }
    return null;
}

// 【v18 B】「倒计时下方是橙色块」这条日志每 15 秒最多一条：
//   findFudai 在等袋循环里每 480ms 跑一次，不节流会把日志刷满。
//   （放在 findFudai 之前声明，避免依赖 let 的声明顺序）

/**
 * 【v18】取「这个位置脚下是什么颜色」：洋红占多少、橙色占多少。
 *   文字兜底的候选（光秃秃一个「08:45」，没有「券/领」字样可过滤）只能靠它来认。
 */
function iconDensityAt(x, y) {
    try {
        let f = getFrame(400);
        if (!f) return { ratio: 0, org: 0 };
        return pinkDensity(f, Math.floor(x), Math.floor(y),
            Math.floor(W * C.bagBoxW / 2), Math.floor(H * C.bagBoxH / 2));
    } catch (e) { }
    return { ratio: 0, org: 0 };
}

/**
 * 【v18 B】这块是不是橙色（券、券包倒计时）？
 *   只用来挡「纯倒计时文字」这类没有身份信息的候选；
 *   带「福袋 / 待参与 / 已参与」的候选一律不受影响（文字比颜色权威）。
 */
function looksCouponOrange(d) {
    if (!d) return false;
    // 洋红已经到「袋身」级别就不算券：可能是袋压在券上，这时点下去大概率还是袋。
    // 宁可多收一个可疑候选，也不能把真袋判成券（漏袋 = 漏开奖）。
    if (d.ratio >= C.bagPinkMin) return false;
    return d.org >= C.couponOrgMin && d.org > d.ratio;
}

// 用“双12红袋/粉紫福袋图标”先走原生找色模板、再退密度核实，区分“会员/活动倒计时”
function hasPinkIcon(x, y) {
    let yy = (typeof y === "number" && y > 0) ? y : Math.floor(H * 0.196);
    let f = null;
    try {
        f = getFrame(400);
        if (f && typeof images !== "undefined" && typeof images.findMultiColors === "function") {
            let rx = Math.max(0, Math.floor(x) - Math.floor(W * 0.048));
            let ry = Math.max(0, Math.floor(yy) - Math.floor(H * 0.032));
            let rw = Math.min(W - rx, Math.floor(W * 0.096));
            let rh = Math.min(H - ry, Math.floor(H * 0.064));
            if (rw >= 10 && rh >= 10) {
                let sx = (W > 0 ? W : 1080) / 1080.0;
                let sy = (H > 0 ? H : 1920) / 1920.0;
                for (let i = 0; i < BAG_MC_TPLS.length; i++) {
                    let tpl = BAG_MC_TPLS[i];
                    let sOffs = _scaleMcOffsets(tpl.offsets);
                    let pt = images.findMultiColors(f, tpl.first, sOffs, {
                        region: [rx, ry, rw, rh], threshold: tpl.th
                    });
                    if (pt) {
                        let cx = Math.floor(pt.x + Math.round((tpl.cdx || 0) * sx));
                        let cy = Math.floor(pt.y + Math.round((tpl.cdy !== undefined ? tpl.cdy : 6) * sy));
                        let dHit = iconDensityAt(cx, cy);
                        if (scoreBagCandidate(f, cx, cy, dHit) >= 0) return true;
                        let dRaw = iconDensityAt(x, yy);
                        if (scoreBagCandidate(f, Math.floor(x), Math.floor(yy), dRaw) >= 0) return true;
                    }
                }
            }
        }
    } catch (e) { }
    let d = iconDensityAt(x, yy);
    return f ? (scoreBagCandidate(f, Math.floor(x), Math.floor(yy), d) >= 0) : isValidBagDensity(d);
}

/**
 * 【v19】点开窗之前，把落点重新「吸」到洋红袋心上。
 *
 * 为什么必须要有：文字兜底给出的 x 是 OCR 文字的 x，而券和袋经常并排
 *   （实测 券 x≈7%、袋 x≈20%；券在左时袋会被挤到 x≈38%）。
 *   文字框一宽 / OCR 抖动，x 就可能落在两件东西中间，甚至落进券的点击热区：
 *   手指按下去，脚本以为点的是袋子，实际打开了「领券」→ 接着就是月付弹窗。
 *   v18 的橙闸门只拦「纯倒计时」这一类候选，拦不住「袋有倒计时但 x 偏了」。
 *
 * 做法：在候选 ±14%W 内每 0.8%W 取一个点，算它在袋身框里的洋红/橙占比，
 *   取「洋红最密、橙又不多」的那一点（score = ratio - org*0.8）。
 * 返回 null = 这一段根本没有洋红袋身 → 这趟不点（宁可漏一次开窗，也不点券）。
 */
function refineBagPoint(c) {
    if (!c || !c.x) return null;
    if (!W || !H || W < 100 || H < 100) return null;
    let f = getFrame(400);
    if (!f) return null;
    let halfW = Math.floor(W * 0.040);
    let halfH = Math.floor(H * 0.021);
    let cy = c.y || Math.floor(H * 0.194);
    let lo = Math.max(Math.floor(W * 0.015), Math.floor(W * 0.012) + halfW);
    let hi = Math.floor(W * C.scanXMax) - halfW;
    let stepX = Math.max(4, Math.floor(W * 0.008));
    let span = Math.floor(W * 0.14);
    let pool = [];
    let ys = [cy];
    let yTopBag = Math.floor(H * 0.172), yBotBag = Math.floor(H * 0.212);
    let cyFixed = Math.floor(H * (cy > H * C.iconYDeep ? 0.276 : 0.194));
    if (Math.abs(cyFixed - cy) > 2) ys.push(cyFixed);
    let cyTopCenter = Math.floor(H * 0.194);
    if ((cy > yBotBag || cy < yTopBag) && Math.abs(cyTopCenter - cy) > 2 && Math.abs(cyTopCenter - cyFixed) > 2) {
        ys.push(cyTopCenter);
    }
    for (let yi = 0; yi < ys.length; yi++) {
        let yy = ys[yi];
        for (let dx = -span; dx <= span; dx += stepX) {
            let x = c.x + dx;
            if (x < lo || x > hi) continue;
            let d = pinkDensity(f, x, yy, halfW, halfH);
            let sc = scoreBagCandidate(f, x, yy, d);
            if (sc < 0) continue;
            pool.push({ x: x, y: yy, ratio: d.ratio, org: d.org, dx: dx, score: sc });
        }
    }
    let bestLocal = null;
    if (pool.length) {
        pool.sort(function (a, b) {
            if (Math.abs(a.score - b.score) > 0.02) return b.score - a.score;
            return Math.abs(a.dx) - Math.abs(b.dx);
        });
        bestLocal = pool[0];
    }
    if (!bestLocal || bestLocal.ratio < 0.145 || bestLocal.y > yBotBag) {
        let g = findBagIcon(0);
        if (g && (!bestLocal || (g.y <= yBotBag && bestLocal.y > yBotBag) || (g.score || g.iconRatio) > bestLocal.score + 0.025)) {
            return { x: g.x, y: g.y, ratio: g.iconRatio, org: g.org || 0, dx: g.x - c.x, score: g.score || g.iconRatio };
        }
    }
    return bestLocal;
}

// 【v22 删除】findFudaiByColor() —— v7 留下的「兼容旧调用名」空壳，
//   全文件零调用（findBagIcon 本身在各处直呼）。留着只会让人以为还有第二条找袋路径。

let lastProductEscAt = 0;

function hasLiveInputQuick() {
    try {
        let yTop = Math.floor(H * 0.84);
        if (textContains("说点什么").boundsInside(0, yTop, W, H).findOnce() ||
            descContains("说点什么").boundsInside(0, yTop, W, H).findOnce() ||
            textContains("聊两句").boundsInside(0, yTop, W, H).findOnce()) {
            lastLiveUiHitAt = Date.now();
            return true;
        }
    } catch (e) { }
    return false;
}

/**
 * 【v32】识别是否误入「热卖商品半屏卡(图1)」或「全屏商品图集大图(图2)」。
 *   图2 特征：「找同款」/「直播间同价」
 *   图1 特征：「进店 + 客服」/「加入购物车」/「立即购买」/「券后价」(无直播间「说点什么」)
 */
function detectProductOverlay(deep) {
    try {
        if (textContains("找同款").findOnce() || descContains("找同款").findOnce() ||
            textContains("直播间同价").findOnce() || descContains("直播间同价").findOnce()) {
            return "PRODUCT_GALLERY";
        }
        if (hasLiveInputQuick()) return "";
        let hasShop = !!(textContains("进店").findOnce() || descContains("进店").findOnce());
        let hasCs = !!(textContains("客服").findOnce() || descContains("客服").findOnce());
        let hasQhj = !!(textContains("券后价").findOnce() || descContains("券后价").findOnce());
        let hasBuy = !!(textContains("加入购物车").findOnce() || textContains("立即购买").findOnce());
        if (hasShop && hasCs) return "PRODUCT_SHEET";
        if (hasQhj || hasBuy) return "PRODUCT_SHEET";
    } catch (e) { }
    if (!deep) return "";
    try {
        let bot = ocrRegion(0, Math.floor(H * 0.85), W, Math.floor(H * 0.13), 1.0);
        let sb = "";
        for (let i = 0; i < bot.length; i++) sb += (bot[i].text || "");
        if (sb.indexOf("说点什么") !== -1 || sb.indexOf("聊两句") !== -1) return "";
        if (sb.indexOf("直播间同价") !== -1 || sb.indexOf("找同款") !== -1) return "PRODUCT_GALLERY";
        if ((sb.indexOf("进店") !== -1 && sb.indexOf("客服") !== -1) ||
            sb.indexOf("加入购物车") !== -1 || sb.indexOf("立即购买") !== -1) return "PRODUCT_SHEET";
        let mid = ocrRegion(0, Math.floor(H * 0.62), W, Math.floor(H * 0.23), 1.0);
        let sm = sb;
        for (let i = 0; i < mid.length; i++) sm += (mid[i].text || "");
        if (sm.indexOf("找同款") !== -1 || sm.indexOf("直播间同价") !== -1) return "PRODUCT_GALLERY";
        if ((sm.indexOf("券后价") !== -1 && (sm.indexOf("进店") !== -1 || sm.indexOf("客服") !== -1 ||
            sm.indexOf("图集") !== -1 || /共\d+款/.test(sm) || sm.indexOf("领券抢购") !== -1)) ||
            (sm.indexOf("图集") !== -1 && sm.indexOf("评价") !== -1)) {
            return "PRODUCT_SHEET";
        }
    } catch (e) { }
    return "";
}

function escapeProductOverlay(why) {
    let now = Date.now();
    if (now - lastProductEscAt < 1800) return false;
    let ov = detectProductOverlay(true);
    if (!ov) return false;
    lastProductEscAt = now;
    log("⚠ 检测到误入「" + (ov === "PRODUCT_GALLERY" ? "商品全屏大图(图2)" : "热卖商品半屏页(图1)") +
        "」(" + (why || "防护") + ") → 按返回退回直播间");
    for (let step = 0; step < 2; step++) {
        if (!isDouyinForeground() || isLiveList() || hasLiveInputQuick()) break;
        lastBackNavAt = Date.now();
        try { back(); } catch (e) { }
        pauseSleep(800);
        dropFrame();
        if (hasLiveInputQuick() || isLiveList()) break;
        ov = detectProductOverlay(true);
        if (!ov) break;
    }
    return true;
}

function isLoadingScreen() {
    let f = getFrame(400);
    if (!f) return true;
    // 【v32】排掉已渲染页（商品全屏大图底部有白色购物车+红按钮、直播底栏有输入条），防图2黑底商品图被误认成黑屏加载
    try {
        if (detectProductOverlay(false) || hasLiveInputQuick() || isEndedPageFast()) return false;
        let ysB = [0.935, 0.955];
        let bright = 0;
        for (let yi = 0; yi < ysB.length; yi++) {
            let yB = Math.floor(H * ysB[yi]);
            for (let xr = 0.48; xr <= 0.88; xr += 0.10) {
                let cB = f.pixel(Math.floor(W * xr), yB);
                if (colors.red(cB) > 180 || colors.green(cB) > 180 || colors.blue(cB) > 180) bright++;
            }
        }
        if (bright >= 2) return false;
    } catch (e) { }
    let pts = [[0.2, 0.2], [0.5, 0.2], [0.8, 0.2], [0.2, 0.5], [0.5, 0.5], [0.8, 0.5], [0.2, 0.8], [0.5, 0.8], [0.8, 0.8]];
    let dark = 0, ok = 0;
    for (let i = 0; i < pts.length; i++) {
        let c = 0;
        try { c = f.pixel(Math.floor(W * pts[i][0]), Math.floor(H * pts[i][1])); } catch (e) { continue; }
        ok++;
        if (colors.red(c) < 28 && colors.green(c) < 28 && colors.blue(c) < 28) dark++;
    }
    if (ok === 0) return false;
    return dark >= Math.floor(ok * 0.85);
}

// ==================== 8. 弹窗读取 / 开窗 / 报名 / 关窗 ====================

function isTaskLine(t) {
    let s = String(t || "");
    if (s.length < 2) return true;
    let kws = ["任务", "已完成", "参与", "评论", "关注", "点赞", "浏览", "分享", "粉丝团", "加入",
        "倒计时", "后开奖", "开奖", "抽奖", "规则", "说明", "人已", "领取", "查看", "0元",
        "免单", "仅剩", "点击", "即可", "剩余", "距结束", "立即", "去完成",
        "达成", "参考价值", "免费购", "双12", "双11", "协议", "店铺会员", "资格"];
    for (let i = 0; i < kws.length; i++) if (s.indexOf(kws[i]) !== -1) return true;
    return false;
}

function stripTitle(t) {
    let s = String(t || "");
    s = s.replace(/双12超级福袋/g, "").replace(/超级福袋/g, "").replace(/福袋奖品/g, "")
        .replace(/（免费购）|\(免费购\)|免费购/g, "")
        .replace(/共\s*\d+\s*份/g, "")
        .replace(/双12|双11/g, "")
        .replace(/福袋/g, "").replace(/奖品/g, "").replace(/恭喜/g, "").replace(/获得/g, "");
    return s;
}

function pickPopupCountdown(items, pillSec, outMeta) {
    // 【v30/v43-2.2】绝不使用顶部胶囊 pillSec；严格限定在弹窗上半区 y<=0.65H（兼容 1/2/3 行任务），
    //   支持「成功参与 / 已参与」与分隔符畸变，拼接「[04] : [18] 后开奖」碎片并输出 anchorY 供高对比复读。
    let yMaxPopup = Math.floor(H * 0.650);
    let anchorY = -1;
    let anchors = ["后开奖", "后结束", "后截止", "距开奖", "距结束", "剩余"];
    let badAnchor = /活动|整场|本场|整点|红包|优惠|券|有效/;
    for (let ai = 0; ai < anchors.length && anchorY < 0; ai++) {
        for (let i = 0; i < items.length; i++) {
            let it = items[i];
            if (it.y > yMaxPopup) continue;
            let t = it.text || "";
            if (t.indexOf(anchors[ai]) === -1) continue;
            if (badAnchor.test(t)) continue;
            anchorY = it.y;
            break;
        }
    }
    if (anchorY < 0) {
        for (let i = 0; i < items.length; i++) {
            let it = items[i];
            if (it.y > yMaxPopup) continue;
            let t = it.text || "";
            if (/(?:已|成功|当前)?参[与予]\//.test(t) || /人\s*(?:已|成功|当前)?参[与予]/.test(t) ||
                t.indexOf("福袋奖品") !== -1) {
                anchorY = it.y;
                break;
            }
        }
    }
    if (outMeta && anchorY > 0) outMeta.anchorY = anchorY;
    if (anchorY < 0) {
        if (outMeta && outMeta.allowBarePair) {
            for (let i = 0; i < items.length; i++) {
                let secB = parseSec(items[i].raw || items[i].text);
                if (secB >= 2 && secB <= 1200) return secB;
            }
            let joinedB = "";
            items.sort(function (a, b) { return a.x - b.x; });
            for (let i = 0; i < items.length; i++) joinedB += (items[i].raw || items[i].text || "") + " ";
            let mB = joinedB.replace(/[Oo〇○]/g, "0").replace(/[lI]/g, "1").match(/(\d{1,2})\s*[:：.,;·\-—_\s]{1,3}\s*(\d{2})/);
            if (mB) {
                let mmB = parseInt(mB[1], 10), ssB = parseInt(mB[2], 10);
                if (mmB <= 20 && ssB < 60 && (mmB * 60 + ssB) >= 2) return mmB * 60 + ssB;
            }
        }
        return 0;
    }

    let rowTol = Math.floor(H * 0.034);
    let rowItems = [];
    for (let i = 0; i < items.length; i++) {
        if (Math.abs(items[i].y - anchorY) <= rowTol) {
            rowItems.push(items[i]);
        }
    }
    if (!rowItems.length) return 0;

    // 先看本行内有没有单项已经完整含 MM:SS（去掉人数前缀再判）
    let anchored = [];
    for (let i = 0; i < rowItems.length; i++) {
        let sRaw = String(rowItems[i].raw || rowItems[i].text || "")
            .replace(/[\d０-９]{1,6}[万千百十]?[人入八Aλ]?\s*(?:已|成功|当前)?参[与予]\s*\/?/g, " ");
        let sec = parseSec(sRaw);
        if (sec >= 2) anchored.push(sec);
    }
    if (anchored.length > 0) {
        let mx = anchored[0];
        for (let i = 1; i < anchored.length; i++) if (anchored[i] > mx) mx = anchored[i];
        return mx;
    }

    // 碎片拼接：兼容「117人 成功参与 / [04] : [18] 后开奖」与分隔符误识
    rowItems.sort(function (a, b) { return a.x - b.x; });
    let merged = "";
    for (let i = 0; i < rowItems.length; i++) {
        merged += (rowItems[i].raw || rowItems[i].text || "") + " ";
    }
    let cleanRow = merged
        .replace(/[\[\]【】()（）]/g, " ")
        .replace(/(\d)\s*[|!]\s*(\d{2})/g, "$1:$2")
        .replace(/[Oo〇○]/g, "0")
        .replace(/[lI]/g, "1")
        .replace(/[：﹕]/g, ":")
        .replace(/[\d０-９]{1,6}[万千百十]?[人入八Aλ]?\s*(?:已|成功|当前)?参[与予]\s*\/?/g, " ");
    let secM = parseSec(cleanRow);
    if (secM >= 2) return secM;
    let mSplit = cleanRow.replace(/\s+/g, " ").match(/(\d{1,2})\s*[:：.,;·\-—_\s]{1,4}\s*(\d{2})\s*(?:后开奖|后结束|后截止|后|$)/);
    if (mSplit) {
        let mm = parseInt(mSplit[1], 10), ss = parseInt(mSplit[2], 10);
        if (mm <= 20 && ss < 60 && (mm * 60 + ss) >= 2) return mm * 60 + ss;
    }
    let mNoSep = cleanRow.replace(/\s+/g, "").match(/(?:^|[^\d])(\d{2})(\d{2})(?:后开奖|后结束|后截止)/);
    if (mNoSep) {
        let mmN = parseInt(mNoSep[1], 10), ssN = parseInt(mNoSep[2], 10);
        if (mmN <= 20 && ssN < 60 && (mmN * 60 + ssN) >= 2) return mmN * 60 + ssN;
    }
    return 0;
}

function readPopupDetail(pillSec) {
    let top = Math.floor(H * C.popupTop);
    let hh = Math.floor(H * C.popupH);
    let items = ocrRegion(0, top, W, hh, 1.0);
    let full = "";
    let prizeAll = "";
    let joinBtn = null;
    let closeBtn = null;
    let structHit = 0, kwHit = 0;
    let taskHeaderY = -1;
    let fanClubYs = [];
    for (let i = 0; i < items.length; i++) {
        let t0 = items[i].text || "";
        if (t0.indexOf("参与任务抽奖") !== -1 || t0.indexOf("抽奖任务已完成") !== -1 || t0.indexOf("福袋任务") !== -1) {
            if (taskHeaderY < 0 || items[i].y < taskHeaderY) taskHeaderY = items[i].y;
        }
        if (t0.indexOf("加入粉丝团") !== -1 || t0.indexOf("加入购物粉丝团") !== -1) {
            fanClubYs.push(items[i].y);
        }
    }
    let fanClubActive = false;
    if (fanClubYs.length > 0) {
        let rowTolFc = Math.floor(H * 0.028);
        for (let fi = 0; fi < fanClubYs.length; fi++) {
            let fy = fanClubYs[fi];
            let rowDone = false, rowTodo = false;
            for (let i = 0; i < items.length; i++) {
                if (Math.abs(items[i].y - fy) > rowTolFc) continue;
                let tx = items[i].text || "";
                if (tx.indexOf("已达成") !== -1 || tx.indexOf("已完成") !== -1) rowDone = true;
                if (tx.indexOf("未达成") !== -1 || tx.indexOf("去完成") !== -1) rowTodo = true;
            }
            if (rowTodo || !rowDone) { fanClubActive = true; break; }
        }
    }
    for (let i = 0; i < items.length; i++) {
        let it = items[i];
        let t = it.text;
        full += t + " ";
        if (t.indexOf("一键发表") !== -1) {
            if (!joinBtn || it.y > joinBtn.y) joinBtn = it;
        } else if (t.indexOf("发表评论") !== -1 && it.y >= H * 0.80) {
            if (!joinBtn) joinBtn = it;
        }
        if (t === "X" || t === "x" || t === "×") { if (!closeBtn) closeBtn = it; }
        if ((taskHeaderY < 0 || it.y < taskHeaderY - Math.floor(H * 0.01)) && !isTaskLine(t)) {
            let s = stripTitle(t);
            if (s) prizeAll += s + " ";
        }
    }
    for (let k = 0; k < STRUCT_KWS.length; k++) {
        if (full.indexOf(STRUCT_KWS[k]) !== -1) { structHit++; kwHit++; }
    }
    full = full.replace(/[\s\u00a0\u3000]+/g, "");
    let isF = (structHit >= 1) && (kwHit >= 1) &&
        (full.indexOf("福袋") !== -1 || full.indexOf("后开奖") !== -1 || full.indexOf("一键发表评论") !== -1 ||
            full.indexOf("请勿离开直播间") !== -1 || full.indexOf("任务已完成") !== -1);
    let looksFudai = isF || (joinBtn !== null) ||
        (full.indexOf("福袋奖品") !== -1) || (full.indexOf("超级福袋") !== -1) ||
        (full.indexOf("福袋") !== -1 && full.length <= 60);
    let joinedStrong = (full.indexOf("任务已完成") !== -1 || full.indexOf("等待开奖") !== -1 ||
        full.indexOf("请勿离开直播间") !== -1 || full.indexOf("请勿离开") !== -1 ||
        full.indexOf("抽奖资格哦") !== -1 || full.indexOf("参与成功") !== -1 ||
        full.indexOf("已参与抽奖") !== -1 || full.indexOf("失去抽奖资格") !== -1);
    // 【v32】修复无边界 1/5 正则误伤商品名/图集；仅匹配括号进度 (0/1) 或「任务」旁进度
    let progSrc = full.replace(/图集[\d\/]+/g, "");
    let taskRatioTodo = false;
    let mProg = progSrc.match(/(?:福袋任务|任务)[^\d(]{0,6}\(?([0-4])\/([1-5])\)?|\(([0-4])\/([1-5])\)/);
    if (mProg) {
        let pDone = parseInt(mProg[1] || mProg[3], 10);
        let pTot = parseInt(mProg[2] || mProg[4], 10);
        if (pDone < pTot) taskRatioTodo = true;
    }
    let hasTodo = taskRatioTodo || (full.indexOf("未达成") !== -1 || full.indexOf("去完成") !== -1 ||
        full.indexOf("立即参与") !== -1 || full.indexOf("一键发表评论") !== -1 ||
        full.indexOf("发表评论") !== -1);
    // 【v32】弹窗无「未达成」且无评论按钮时，「已达成」也是强已报名证据（兼容 1/2 行任务已报名截图）
    if (!hasTodo && !joinBtn && full.indexOf("已达成") !== -1) joinedStrong = true;
    let statless = full
        .replace(/(?:已|成功|当前)?参[与予](人数|用户数)[^\u4e00-\u9fa5]{0,4}[\d０-９]{0,6}/g, "")
        .replace(/[\d０-９]{1,6}(?:[.,][\d０-９]+)?[万千百十]?[^\u4e00-\u9fa5]{0,4}[人入八Aλ]?[^\u4e00-\u9fa5]{0,4}(?:已|成功|当前)?参[与予]/g, "");
    let joinedLoose = (statless.indexOf("已参与") !== -1 || statless.indexOf("已参予") !== -1);
    let joinedFlag = !hasTodo && (joinedStrong || joinedLoose);
    let joinedWeak = (!joinedStrong && !hasTodo && joinedLoose);
    let metaD = { anchorY: 0 };
    let minSecD = pickPopupCountdown(items, 0, metaD);
    if (minSecD <= 0 && (isF || looksFudai)) {
        let nSecD = readPopupCountdownNodeFast();
        if (nSecD > 0) minSecD = nSecD;
    }
    return {
        items: items,
        full: full,
        prizeText: prizeAll.trim(),
        minSec: minSecD,
        _anchorY: metaD.anchorY || 0,
        isFudai: isF,
        looksFudai: looksFudai,
        joinBtn: joinBtn,
        closeBtn: closeBtn,
        joined: joinedFlag,
        joinedStrong: joinedStrong,
        joinedWeak: joinedWeak,
        hasTodo: hasTodo,
        lost: (full.indexOf("失去抽奖资格") !== -1),
        fanClub: (full.indexOf("粉丝团") !== -1),
        fanClubBtn: fanClubActive,
        hasCommentBtn: (full.indexOf("一键发表评论") !== -1 || full.indexOf("发表评论") !== -1 || joinBtn !== null)
    };
}

function hasFudaiPopupNodeQuick() {
    try {
        let yTop = Math.floor(H * 0.30);
        let yBot = Math.floor(H * 0.96);
        if (textContains("一键发表评论").boundsInside(0, yTop, W, H).findOnce()) return true;
        if (textContains("超级福袋").boundsInside(0, yTop, W, yBot).findOnce()) return true;
        if (textContains("福袋奖品").boundsInside(0, yTop, W, yBot).findOnce()) return true;
        if (textContains("请勿离开直播间").boundsInside(0, yTop, W, yBot).findOnce()) return true;
        if (textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, yBot).findOnce()) return true;
        if (textContains("开奖结束").boundsInside(0, yTop, W, Math.floor(H * 0.90)).findOnce()) return true;
        if (textContains("本场已结束").boundsInside(0, yTop, W, Math.floor(H * 0.90)).findOnce()) return true;
    } catch (e) { }
    return false;
}

function readPopupCountdownNodeFast() {
    try {
        let yTop = Math.floor(H * 0.340);
        let yBot = Math.floor(H * 0.640);
        let anchor = textContains("后开奖").boundsInside(0, yTop, W, yBot).findOnce() ||
            descContains("后开奖").boundsInside(0, yTop, W, yBot).findOnce() ||
            textContains("后结束").boundsInside(0, yTop, W, yBot).findOnce();
        if (!anchor) return 0;
        let t = ((anchor.text() || "") + " " + (anchor.desc() || "")).trim();
        if (/活动|整场|本场|整点|红包|优惠|券|有效/.test(t)) return 0;
        let sec = parseSec(t);
        if (sec >= 2) return sec;
    } catch (e) { }
    return 0;
}

function readPopupTimeRetry(room, bag, dPre) {
    let d = dPre || readPopupDetail(0);
    if (!d.isFudai && !d.looksFudai) return { sec: 0, d: d };
    if (d.minSec > 0) return { sec: d.minSec, d: d };

    // 0) 零 OCR 快道：无障碍节点里直接挂着「XX:XX 后开奖」时立刻读走
    let nodeSec = readPopupCountdownNodeFast();
    if (nodeSec > 0) return { sec: nodeSec, d: d };

    let meta = { anchorY: d._anchorY || 0 };
    if (!meta.anchorY && d.items && d.items.length) pickPopupCountdown(d.items, 0, meta);

    // ① 【合】有 anchorY 时只切单行窄条 (2.0×)，无 anchorY 再切中带 0.405~0.580H (2.0×)
    try {
        let ay = meta.anchorY || 0;
        let fL = ay > 0 ? Math.floor(W * 0.38) : Math.floor(W * 0.40);
        let fT = ay > 0 ? Math.max(Math.floor(H * 0.35), ay - Math.floor(H * 0.036)) : Math.floor(H * 0.405);
        let fW = ay > 0 ? Math.floor(W * 0.58) : Math.floor(W * 0.56);
        let fH = ay > 0 ? Math.floor(H * 0.072) : Math.floor(H * 0.175);
        let itemsFast = ocrRegion(fL, fT, fW, fH, 2.0);
        let secF = pickPopupCountdown(itemsFast, 0, meta);
        if (secF > 0) return { sec: secF, d: d };
    } catch (e) { }

    // ② 【合】单次高对比二值化 2.2× + 同帧右半区 bare-pair 复用（AUTO 兼容双12浅粉白底暗红字与旧版暗底白字）
    try {
        let ay2 = meta.anchorY || 0;
        let stripT = ay2 > 0 ? Math.max(Math.floor(H * 0.35), ay2 - Math.floor(H * 0.036)) : Math.floor(H * 0.415);
        let stripH = ay2 > 0 ? Math.floor(H * 0.072) : Math.floor(H * 0.160);
        let itemsC = ocrRegionContrast(Math.floor(W * 0.42), stripT, Math.floor(W * 0.54), stripH, 2.2, 165, "AUTO");
        let secC = pickPopupCountdown(itemsC, 0, meta);
        if (secC > 0) return { sec: secC, d: d };
        let rightItems = [];
        let rxMin = Math.floor(W * 0.60);
        for (let i = 0; i < itemsC.length; i++) {
            if (itemsC[i].x >= rxMin) rightItems.push(itemsC[i]);
        }
        if (rightItems.length > 0) {
            let secB = pickPopupCountdown(rightItems, 0, { allowBarePair: true });
            if (secB > 0) return { sec: secB, d: d };
        }
    } catch (e) { }

    // ③ 【合】等待 1 帧短渐显 (240ms)，只做一次无障碍快查 + 紧凑区 1.8× 复读
    pauseSleep(240);
    dropFrame();
    let nodeSec2 = readPopupCountdownNodeFast();
    if (nodeSec2 > 0) return { sec: nodeSec2, d: d };
    try {
        let items2 = ocrRegion(Math.floor(W * 0.36), Math.floor(H * 0.400),
            Math.floor(W * 0.62), Math.floor(H * 0.200), 1.8);
        let sec2 = pickPopupCountdown(items2, 0, meta);
        if (sec2 > 0) return { sec: sec2, d: d };
        if (meta.anchorY > 0) {
            let st3 = Math.max(Math.floor(H * 0.35), meta.anchorY - Math.floor(H * 0.036));
            let itemsC3 = ocrRegionContrast(Math.floor(W * 0.62), st3, Math.floor(W * 0.34), Math.floor(H * 0.072), 2.2, 165, "AUTO");
            let sec3 = pickPopupCountdown(itemsC3, 0, { allowBarePair: true });
            if (sec3 > 0) return { sec: sec3, d: d };
        }
    } catch (e) { }
    return { sec: 0, d: d };
}

/**
 * 【v14】券/权益弹窗判定（重写：旧版把直播间的聊天和商品卡当成了券弹窗）。
 *
 * 实机日志（13:43~13:47，14 次）：
 *   「点到券/权益弹窗（领券下单更划算◆6彬彬來）」—— 这根本不是弹窗，是评论区的一条留言
 *   「领券下单更划算」+ 用户名。旧版只看「命中任意一个券类词」，而 readPopupDetail 扫的是
 *   0.33~1.0H 整块，聊天区和底部商品卡（"会员券 满100减10"）全在扫描范围里，
 *   于是每点一次袋子都可能被判成「点到了券」。
 * 后果不只是误报：那个分支会 closePopup() + memoCouponX(袋子的 x)，
 *   把**福袋自己的位置**拉黑 10 分钟 → 之后每次开窗都直接跳过（日志里连续 98 条
 *   「点了福袋但弹窗没出来」，其实一次都没点）。这就是「福袋识别不出来」的真凶。
 *
 * 新判据三档：
 *   ① 出现「福袋/后开奖」→ 一定不是券（保留旧行为）；
 *   ② 出现直播间界面特征（说点什么/讲解中/加入直播间/小时榜）→ 说明读到的是直播间画面，
 *      不是弹窗 → 判 false；
 *   ③ 券类词分强弱：强词（弹窗按钮级）命中 1 个即算；弱词（聊天里也会出现）要命中 2 个。
 */
function isCouponPopup(s) {
    if (!s) return false;
    if (s.indexOf("福袋") !== -1 || s.indexOf("后开奖") !== -1) return false;

    // ② 直播间界面特征：这些字只在「没有弹窗」的直播画面上出现
    let roomKws = ["说点什么", "讲解中", "加入直播间", "小时榜"];
    for (let i = 0; i < roomKws.length; i++) if (s.indexOf(roomKws[i]) !== -1) return false;

    // ③ 强词：只有弹窗上的按钮/标题才这么写
    let strong = ["立即使用", "开心收下", "去使用", "领取并使用", "恭喜获得", "恭喜领取",
        "领取成功", "已放入卡包", "满减券", "优惠券", "券包", "立即领取", "去凑单"];
    for (let i = 0; i < strong.length; i++) if (s.indexOf(strong[i]) !== -1) return true;

    // 弱词：聊天、商品卡里都可能出现，必须凑够 2 个
    let weak = ["满减", "领券", "红包", "翻卡", "券后", "元券", "立减", "购物金",
        "权益", "非商品", "直播间内", "仅限", "不可用", "不支持", "请到直播间", "该权益"];
    let hit = 0;
    for (let i = 0; i < weak.length; i++) if (s.indexOf(weak[i]) !== -1) hit++;
    return hit >= 2;
}

function isCouponX(room, x) {
    if (!room || !room.couponXs) return false;
    let now = Date.now();
    for (let i = 0; i < room.couponXs.length; i++) {
        let e = room.couponXs[i];
        if (!e || typeof e.x !== "number") continue;
        // 【v14】10 分钟 / ±5%W → 3 分钟 / ±3%W：一次误判不该让整间房 10 分钟开不了窗
        if (now - e.t > 3 * 60000) continue;
        if (Math.abs(e.x - x) < W * 0.03) return true;
    }
    return false;
}

function memoCouponX(room, x) {
    if (!room) return;
    if (!room.couponXs) room.couponXs = [];
    room.couponXs.push({ x: x, t: Date.now() });
    if (room.couponXs.length > 6) room.couponXs.shift();
}

// ==================== 12.5 【v10】抖音月付弹窗 ====================
/**
 * 「抖音月付 · 领月付额度得 30 元优惠券」这张半屏弹窗，
 * 是脚本点福袋时偶尔点偏（点到福袋旁边的活动挂件）弹出来的。
 *
 * 它和券弹窗不一样：**点弹窗外面关不掉**，只能点左上角那个 X；
 * 而且它占着屏幕下半部分，会把「福袋弹窗 / 评论按钮 / 下滑手势」全挡住 ——
 * 实机日志里代价是 90 秒「标题读不到」+ 连开三次报名都失败。
 *
 * 所以专杀：识别到就点左上角 X，其余什么都不动（不改任何既有流程）。
 */
let MONTHPAY_KWS = ["抖音月付", "领月付额度", "月付新客专享", "月付立减券"];

/** 最便宜的一步：只看无障碍节点。主循环每轮都会调，必须控制在几十毫秒内。 */
function monthPayNodeHit() {
    try {
        if (textContains("抖音月付").findOnce()) return true;
        if (textContains("领月付额度").findOnce()) return true;
    } catch (e) { }
    return false;
}

/**
 * deep=false：只查节点（快，用于高频调用）
 * deep=true ：节点查不到时再扫标题那条窄带（0.34~0.48H，一次 0.3~0.5 秒）
 *   为什么要 OCR 兜底：这类半屏弹窗的标题有时是图片/自定义控件，节点树里没有文字。
 */
function isMonthPayPopup(deep) {
    if (monthPayNodeHit()) return true;
    if (!deep) return false;
    // 【v17】原来只扫 0.34~0.48H 这一条窄带，实机这张弹窗的「抖音月付」小标题在 0.43H、
    //   「领月付额度得30元优惠券」大标题在 0.50H —— 窄带只压到标题一半，OCR 经常读不全。
    //   现在扫 0.33~0.66H（小标题 + 大标题 + 券面），但仍不下到 0.66H 以下：
    //   下方是「同意协议 / 开通并支付」，那里绝不能当成识别区。
    let items = ocrRegion(0, Math.floor(H * 0.33), W, Math.floor(H * 0.33), 1.0);
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text || "";
        for (let k = 0; k < MONTHPAY_KWS.length; k++) {
            if (t.indexOf(MONTHPAY_KWS[k]) !== -1) return true;
        }
    }
    return false;
}

/**
 * 左上角 X 的纵坐标 = 「抖音月付」标题这一行的中线。
 * 半屏弹窗的高度会随内容变，写死 0.45H 早晚会偏；标题和 X 永远同一行，所以拿标题定位。
 */
function monthPayTitleY() {
    try {
        let n = textContains("抖音月付").findOne(40);
        if (n) {
            let b = n.bounds();
            if (b && b.centerY() > 0) return b.centerY();
        }
    } catch (e) { }
    let items = ocrRegion(0, Math.floor(H * 0.33), W, Math.floor(H * 0.33), 1.0);
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text || "";
        if (t.indexOf("抖音月付") !== -1 || t.indexOf("月付") !== -1) return items[i].y;
    }
    return 0;
}

function closeMonthPayPopup() {
    if (!isMonthPayPopup(true)) return false;
    let ty = monthPayTitleY();
    if (!ty) ty = Math.floor(H * 0.449);        // 实测：1080×1920 上 X 在 y≈862
    let x = Math.floor(W * 0.062);              // 实测：x≈67
    // 只在标题这一行左右试，绝不往下走：下方是「同意协议 / 开通并支付」红按钮，
    // 点中会真的去开通月付（比弹窗本身危险得多）。
    let cands = [
        [x, ty],
        [x, ty + Math.floor(H * 0.014)],
        [x, ty - Math.floor(H * 0.014)],
        [Math.floor(W * 0.078), ty]
    ];
    for (let i = 0; i < cands.length; i++) {
        safeClick(cands[i][0], cands[i][1], 4, true);
        pauseSleep(420);
        if (!isMonthPayPopup(true)) {
            log("已关闭「抖音月付」弹窗（点左上角 X）");
            dropFrame();
            return true;
        }
    }
    log("「抖音月付」弹窗没关掉（左上角 X 没命中）→ 试返回键");
    // 【v17】月付是底部半屏，系统返回键一定关得掉；而这里已经确认「月付还在」，
    //   所以 back() 不会误退直播间（这是 v4 当初禁用 back 兜底时唯一没考虑到的例外）。
    try { back(); } catch (e2) { }
    pauseSleep(750);
    if (!isMonthPayPopup(true)) {
        log("已关闭「抖音月付」弹窗（返回键）");
        dropFrame();
        return true;
    }
    log("「抖音月付」弹窗仍没关掉（返回键也无效），本轮交给下一轮");
    return false;
}

/**
 * 节流版：主循环 / 等袋循环每轮都会问一次。
 * 节点快查约 50ms；OCR 兜底 0.3~0.5 秒，全局 3 秒最多一次 —— 否则光检测就把主循环拖慢。
 * 真正要判的时候（closeMonthPayPopup 内部）用 deep=true 绕过节流。
 */
let lastMonthPayTryAt = 0;
// 【v17】「这一屏不像直播间」的连续计数。要连续几次才按返回键 ——
//   进房/转场落地的那 1~2 秒，输入框还没渲染出来，单次判定会误按 back（back 会退掉整间房）。
let overlayMiss = 0;
let popupCloseFailStreak = 0;
let lastOverlayBackAt = 0;
// 【v17】最近一次「转场落地」的时刻。落地后 6 秒内不做「不在直播间」判定：
//   刚滑进来的那 1~2 秒，输入框还没渲染，直接判可疑会误按 back（back 会退掉整间房）。
let lastArriveAt = 0;
let lastMonthPayDeepAt = 0;
function monthPayGuard(minGapMs) {
    let now = Date.now();
    let gap = (typeof minGapMs === "number") ? minGapMs : 1500;
    if (now - lastMonthPayTryAt < gap) return false;
    lastMonthPayTryAt = now;
    if (monthPayNodeHit()) return closeMonthPayPopup();
    if (hasLiveInputQuick()) return false;
    if (now - lastMonthPayDeepAt < 3000) return false;
    lastMonthPayDeepAt = now;
    if (!isMonthPayPopup(true)) return false;
    return closeMonthPayPopup();
}

function consumeOpenedPopupDetail(room, pillSec) {
    let rk = room ? room.key : "";
    if (_lastOpenedPopup && (Date.now() - _lastOpenedPopup.at) < 2500 &&
        (!rk || !_lastOpenedPopup.roomKey || _lastOpenedPopup.roomKey === rk)) {
        let d = _lastOpenedPopup.detail;
        _lastOpenedPopup = null;
        if (d) return d;
    }
    _lastOpenedPopup = null;
    return readPopupDetail(pillSec || 0);
}

let _lastPopupClosedAt = 0;

function popupLikelyOpenQuick() {
    if (popupBlockingQuick()) return true;
    try {
        let yTop = Math.floor(H * 0.30);
        if (textContains("超级福袋").boundsInside(0, yTop, W, H).findOnce() ||
            textContains("请勿离开直播间").boundsInside(0, yTop, W, H).findOnce()) return true;
        if (textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, H).findOnce()) return true;
        if (textContains("开奖结束").boundsInside(0, yTop, W, Math.floor(H * 0.90)).findOnce()) return true;
        if (textContains("本场已结束").boundsInside(0, yTop, W, Math.floor(H * 0.90)).findOnce()) return true;
    } catch (e) { }
    if (findJoinButtonByBand()) return true;
    let pb = findPinkButton();
    if (pb && !isPinkCheckSuppressed(pb, false)) {
        let vm = verifyBlockingPopupModal(pb);
        return !!(vm && vm.ok);
    }
    // 直播间输入栏「说点什么」已在且上方无任何弹窗节点/红钮/粉钮 → 零 OCR 秒判定已关闭
    if (hasLiveInputQuick()) return false;
    // 只扫弹窗顶部标题极窄带 0.33~0.48H（比 popupStillOpen 的 0.67H 快 5 倍以上）
    try {
        let hdr = ocrRegion(0, Math.floor(H * 0.33), W, Math.floor(H * 0.15), 1.0);
        for (let i = 0; i < hdr.length; i++) {
            let t = hdr[i].text || "";
            if (t.indexOf("超级福袋") !== -1 || t.indexOf("完成任务") !== -1 || t.indexOf("福袋奖品") !== -1 ||
                t.indexOf("开奖结束") !== -1 || t.indexOf("本场已结束") !== -1 || t.indexOf("已开奖") !== -1) return true;
        }
    } catch (e) { }
    return false;
}

function closePopup() {
    _lastOpenedPopup = null;
    if (detectProductOverlay(false)) { escapeProductOverlay("closePopup 发现商品页"); return true; }
    fastTap(Math.floor(W * 0.5), Math.floor(H * 0.262));
    pauseSleep(90);
    if (detectProductOverlay(false)) { escapeProductOverlay("关窗首点误入商品页"); return true; }
    if (!popupLikelyOpenQuick()) { _lastPopupClosedAt = Date.now(); return true; }
    fastTap(Math.floor(W * 0.5), Math.floor(H * 0.225));
    pauseSleep(110);
    if (detectProductOverlay(false)) { escapeProductOverlay("关窗二点误入商品页"); return true; }
    if (!popupLikelyOpenQuick()) { _lastPopupClosedAt = Date.now(); return true; }
    // 点空白关不掉（券弹窗/结果弹窗就是这样）→ 走多点验证关闭
    let ok = closePopupSmart(false);
    if (ok) _lastPopupClosedAt = Date.now();
    return ok;
}

function joinPopupStillOpen() {
    try {
        let yTop = Math.floor(H * 0.30);
        if (textContains("一键发表评论").findOnce()) return true;
        if (textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, H).findOnce()) return true;
        if (textContains("请勿离开直播间").boundsInside(0, yTop, W, H).findOnce()) return true;
        if (textContains("后开奖").boundsInside(0, Math.floor(H * 0.40), W, H).findOnce()) return true;
        if (textContains("超级福袋").boundsInside(0, yTop, W, H).findOnce()) return true;
    } catch (e) { }
    if (findJoinButtonByBand()) return true;
    // 无障碍弹窗节点与红按钮全退、且直播底栏「说点什么」已露面 → 零 OCR 秒确认已关
    if (hasLiveInputQuick()) return false;
    let top = Math.floor(H * 0.850);
    let hh = Math.max(80, Math.floor(H * 0.958) - top);
    let items = ocrRegion(0, top, W, hh, 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    full = full.replace(/[\s\u00a0\u3000]+/g, "");
    // 【v34】去掉宽泛「开奖/已完成/距开奖」：直播间底部弹幕/横幅经常带这几个字，导致已关闭弹窗又走 9 秒重关。
    let kws = ["超级福袋", "福袋奖品", "后开奖", "一键发表评论", "任务已完成", "请勿离开直播间"];
    for (let i = 0; i < kws.length; i++) if (full.indexOf(kws[i]) !== -1) return true;
    return false;
}

function closeJoinPopupFast() {
    _lastOpenedPopup = null;
    if (detectProductOverlay(false)) { escapeProductOverlay("closeJoinPopupFast 发现商品页"); return true; }
    if (!joinPopupStillOpen()) { _lastPopupClosedAt = Date.now(); return true; }
    fastTap(Math.floor(W * 0.5), Math.floor(H * 0.262));
    pauseSleep(90);
    if (detectProductOverlay(false)) { escapeProductOverlay("快关窗首点误入商品页"); return true; }
    if (!joinPopupStillOpen()) { _lastPopupClosedAt = Date.now(); return true; }
    pauseSleep(140);
    if (!joinPopupStillOpen()) { _lastPopupClosedAt = Date.now(); return true; }
    fastTap(Math.floor(W * 0.5), Math.floor(H * 0.225));
    pauseSleep(90);
    if (detectProductOverlay(false)) { escapeProductOverlay("快关窗二点误入商品页"); return true; }
    if (!joinPopupStillOpen()) { _lastPopupClosedAt = Date.now(); return true; }
    pauseSleep(140);
    if (!joinPopupStillOpen()) { _lastPopupClosedAt = Date.now(); return true; }
    return closePopup();
}

/**
 * 【v38】开窗前后若检测/撞上「开奖结果弹窗/券杯」（即使底下还压着福袋弹窗），
 * 立即结算结果并把叠层弹窗彻底清干净，防止返回后把「我知道了 + 底层福袋弹窗」留屏卡死。
 */
function trySettleResultOverlay(room, d) {
    let full = String((d && d.full) || "");
    let hasModalText = /(未中奖|好运在路上|没有中奖|谢谢参与|等1人抽中|差一点|填写地址|收货地址|去填写|领取并使用|立即使用|开心收下|开心领取|我知道了|知道了|查看全部名单)/.test(full);
    let pbRes = findPinkButton();
    let hasPinkModal = !!(pbRes && !isPinkCheckSuppressed(pbRes, false));
    let hasCouponModal = !!(hasPinkModal && !(d && d.hasCommentBtn) && full.indexOf("后开奖") === -1 &&
        (isCouponPopup(full) || (/(去使用|恭喜获得|恭喜领取|已放入卡包|立即领取)/.test(full) && !hasLiveRoomMarkersInText(full))));
    let isRes = !!(findKnowNode() || hasModalText || hasCouponModal);
    if (!isRes) return "";
    let hintPre = (d && d.items) ? buildCloseHint(d.items) : null;
    let clr = clearBlockingResultPopup(room, true, hintPre);
    if (popupStillOpen(false) || isFudaiPopupOpenFast()) closePopupSmart(false, false);
    if (clr === "WIN" || clr === "LOSE" || clr === "COUPON" || clr === "TIMEBUG") {
        if (clr !== "TIMEBUG" && room) { room.drewAt = Date.now(); resetRoomBag(room); }
        return "DRAW_SETTLED";
    }
    return clr ? "CLEARED" : "";
}

function ensurePopupOpen(room, bag, opts) {
    _lastOpenedPopup = null;
    let skipPre = !!(opts && opts.skipPreGuard);
    let fastWait = !!(opts && opts.fastWait);
    let preCleared = false;
    if (!skipPre) {
        // 【v29/v43-2.3】先用零成本无障碍/未抑制粉钮判当前是否可能已有弹窗或月付浮层，
        //   双12直播间背景/服饰命中 findPinkButton 时先走轻量 verifyBlockingPopupModal 核实并抑制 6s，不再开窗前白跑全屏 OCR。
        let nodeFudai = false;
        try {
            let yPopMin = Math.floor(H * 0.30);
            nodeFudai = !!(textContains("一键发表评论").findOnce() ||
                textContains("超级福袋").boundsInside(0, yPopMin, W, H).findOnce() ||
                descContains("超级福袋").boundsInside(0, yPopMin, W, H).findOnce());
        } catch (e) { }
        let hasLiveBar = hasLiveInputQuick();
        let pbPre = (nodeFudai || hasLiveBar) ? null : findPinkButton();
        if (pbPre && isPinkCheckSuppressed(pbPre, false)) pbPre = null;
        let hasPopupCue = nodeFudai || popupBlockingQuick() || monthPayNodeHit();

        if (!hasPopupCue && !hasLiveBar && !pbPre && (Date.now() - lastLiveUiHitAt > 2500) && feedUiHit(false)) {
            log("[" + (room ? room.name : "?") + "] 当前是推荐流，不在直播间 → 不开窗、不点击");
            return "NO_ICON";
        }

        // 月付节点命中才清（零 OCR 开销）；或主循环 1.5s 守卫兜底
        if (monthPayNodeHit()) monthPayGuard(0);
        let preModalOk = hasPopupCue;
        if (!preModalOk && pbPre) {
            let vmPre = verifyBlockingPopupModal(pbPre);
            preModalOk = !!(vmPre && vmPre.ok);
        }
        if (preModalOk) {
            let d0 = readPopupDetail(bag ? bag.remainSec : 0);
            let st0 = trySettleResultOverlay(room, d0);
            if (st0 === "DRAW_SETTLED") return "DRAW_SETTLED";
            if (st0 === "CLEARED") {
                preCleared = true;
                pauseSleep(200);
                dropFrame();
            } else if (d0.isFudai || d0.looksFudai) {
                _lastOpenedPopup = { roomKey: room ? room.key : "", at: Date.now(), detail: d0 };
                return "OK";
            } else if (isCouponPopup(String(d0.full || "")) || popupStillOpen(false)) {
                preCleared = true;
                closePopupSmart(false, true);
                pauseSleep(200);
                dropFrame();
            }
        }
    }

    let cand = (!preCleared && bag && bag.x > 0) ? bag : findFudai(false, 0);
    if (!cand) { log("未找到福袋图标，无法开弹窗"); return "NO_ICON"; }

    // 【v17】把「要点哪儿、凭什么点的」写进日志 —— 以前只记「点了没弹出来」，
    //   出问题只能靠猜（用户问「这是点到哪里了」时，日志里一个坐标都没有）。
    log("[" + (room ? room.name : "?") + "] 开窗候选：x=" + Math.round(cand.x / W * 100) +
        "% y=" + Math.round(cand.y / H * 100) + "%" +
        (cand.src ? " 来源:" + cand.src : "") +
        (cand.tag ? " 标签:「" + String(cand.tag).slice(0, 10) + "」" : ""));

    // 【v19 戊】点前像素复核：把落点吸到洋红袋心上（券和袋并排时这一下是关键）。
    //   关掉开关 = 退回 v18 行为（只在排查时用）。
    if (storage.get("strictClickGuard", true) && !cand.fastConfirmed) {
        let rp = refineBagPoint(cand);
        if (!rp) {
            // 再给 250ms：可能正卡在渲染中间帧，重取一次
            pauseSleep(250);
            dropFrame();
            rp = refineBagPoint(cand);
        }
        if (!rp) {
            let dd = iconDensityAt(cand.x, cand.y);
            log("[" + (room ? room.name : "?") + "] ⛔ 点前复核没过：x=" + Math.round(cand.x / W * 100) +
                "% 附近没有洋红袋身（洋红 " + dd.ratio.toFixed(2) + " / 橙 " + dd.org.toFixed(2) +
                "）→ 这次不点，避免点到券");
            return "NO_POPUP";
        }
        if (Math.abs(rp.x - cand.x) > W * 0.012) {
            log("[" + (room ? room.name : "?") + "] 点前复核把落点从 x=" + Math.round(cand.x / W * 100) +
                "% 修正到 x=" + Math.round(rp.x / W * 100) + "%（洋红 " + rp.ratio.toFixed(2) +
                " / 橙 " + rp.org.toFixed(2) + "）");
        }
        cand = { x: rp.x, y: rp.y, remainSec: cand.remainSec, tag: cand.tag, state: cand.state,
            src: cand.src, iconRatio: rp.ratio };
    }

    // 只点识别出来的那一个袋子。默认它已经是「整条带里洋红最密的那块」，
    // 不再往右找第二个候选 —— 右边那个基本就是券。
    let tries = [cand];
    let offs = [[0, 0]];
    let sawOtherPopup = false;   // 【v7】真的弹出了「别的东西」才算点错位置
    let clickedAny = false;      // 【v14】候选全被券冷却跳过时要能说清楚
    for (let ti = 0; ti < tries.length; ti++) {
        let c = tries[ti];
        if (isCouponX(room, c.x)) {
            let dpx = iconDensityAt(c.x, c.y);
            if (isValidBagDensity(dpx)) {
                log("[" + (room ? room.name : "?") + "] 位置 x=" + Math.round(c.x / W * 100) +
                    "% 在券冷却里，但当前是福袋袋身（" + dpx.ratio.toFixed(2) + "）→ 放行");
            } else {
                log("[" + (room ? room.name : "?") + "] 位置 x=" + Math.round(c.x / W * 100) +
                    "% 在券冷却里，本次跳过（3 分钟后自动解除）");
                continue;
            }
        }
        let hitOther = false;
        for (let oi = 0; oi < offs.length; oi++) {
            waitIfPaused();
            let tapX = c.x + offs[oi][0], tapY = c.y + offs[oi][1];
            let tapAt = Date.now();
            act("open", "开袋 x" + Math.round(tapX / W * 100) + "% y" + Math.round(tapY / H * 100) + "%", 0);
            try { press(Math.max(8, Math.min(W - 8, Math.floor(tapX) + random(-3, 3))), Math.max(8, Math.min(H - 8, Math.floor(tapY) + random(-3, 3))), random(42, 68)); } catch (e) { }
            dropFrame();
            clickedAny = true;
            if (fastWait) {
                // 【合】手动「验」快速开窗：130ms 起按 40ms 轮询弹窗特征（上限 350ms）
                pauseSleep(130);
                let wt0 = Date.now();
                while (Date.now() - wt0 < 220) {
                    if (hasFudaiPopupNodeQuick() || findJoinButtonByBand() || findKnowNode()) break;
                    sleep(40);
                }
                dropFrame();
            } else {
                // 【合】150ms 起轮询弹窗特征（上限 490ms），对齐 v1-c 闪电接窗节奏
                pauseSleepManual(150);
                let wt1 = Date.now();
                while (Date.now() - wt1 < 340) {
                    if (hasFudaiPopupNodeQuick() || findJoinButtonByBand() || findKnowNode() || monthPayNodeHit()) break;
                    sleep(45);
                }
                dropFrame();
            }
            let d = readPopupDetail(bag ? bag.remainSec : 0);
            if (!d.isFudai && !d.looksFudai) {
                let liveMarkers = hasLiveRoomMarkersInText(d.full);
                let hasUiCue = hasFudaiPopupNodeQuick() || !!findJoinButtonByBand() || !!findKnowNode() || monthPayNodeHit();
                if (hasUiCue || !liveMarkers || isLoadingScreen()) {
                    pauseSleepManual(240);
                    dropFrame();
                    d = readPopupDetail(bag ? bag.remainSec : 0);
                    liveMarkers = hasLiveRoomMarkersInText(d.full);
                    hasUiCue = hasFudaiPopupNodeQuick() || !!findJoinButtonByBand() || !!findKnowNode() || monthPayNodeHit();
                }
            }
            let stHit = trySettleResultOverlay(room, d);
            if (stHit === "DRAW_SETTLED") {
                log("[" + (room ? room.name : "?") + "] 开袋时撞上开奖结果弹窗 → 已结算并清窗");
                act("open", "开窗撞开奖已结算", 1);
                return "DRAW_SETTLED";
            }
            if (stHit === "CLEARED") {
                sawOtherPopup = true;
                hitOther = true;
                break;
            }
            if (d.isFudai || d.looksFudai) {
                _lastOpenedPopup = { roomKey: room ? room.key : "", at: Date.now(), detail: d };
                act("open", "弹窗已开", 1);
                return "OK";
            }
            let liveMarkers = hasLiveRoomMarkersInText(d.full);
            let hasUiCue = hasFudaiPopupNodeQuick() || !!findJoinButtonByBand() || !!findKnowNode() || monthPayNodeHit();
            let liveOk = liveMarkers || liveRoomUiHit();
            if (!liveOk && !(hasFudaiPopupNodeQuick() || isFudaiPopupOpenFast())) {
                if (isMonthPayPopup(true)) {
                    log("[" + (room ? room.name : "?") + "] 点福袋弹出「抖音月付」→ 关掉，" +
                        "这个位置不拉黑（袋子本身是对的）");
                    closeMonthPayPopup();
                    hitOther = true;
                    sawOtherPopup = true;
                    break;
                }
                if (!isLiveList() && !feedUiHit(true) && (Date.now() - lastBackNavAt > 2500)) {
                    log("[" + (room ? room.name : "?") + "] 点 x=" + Math.round(tapX / W * 100) +
                        "% y=" + Math.round(tapY / H * 100) +
                        "% 之后直播间 UI 消失（点开了店铺页/商品页）→ 按返回退回，并记住这个位置别点");
                    lastBackNavAt = Date.now();
                    try { back(); } catch (e) { }
                    pauseSleep(850);
                } else {
                    log("[" + (room ? room.name : "?") + "] 点后直播间 UI 消失，当前疑为列表/推荐流或刚返回过 → 不按返回");
                }
                memoCouponX(room, c.x);
                hitOther = true;
                sawOtherPopup = true;
                break;
            }
            let strongCouponTxt = /(领取并使用|开心收下|开心领取|已放入卡包|恭喜获得|恭喜领取|去凑单)/.test(d.full);
            if ((strongCouponTxt || (!liveMarkers && !hasLiveInputQuick())) && isCouponPopup(d.full)) {
                if (strongCouponTxt || popupStillOpen(false)) {
                    log("[" + (room ? room.name : "?") + "] 点开的是券/权益弹窗（" +
                        (d.full.trim().slice(0, 12) || "无文字") + "），关掉并记住该位置");
                    memoCouponX(room, c.x);
                    closePopup();
                    hitOther = true;
                    sawOtherPopup = true;
                    break;
                }
                log("[" + (room ? room.name : "?") + "] 读到券类文字但没有弹窗（聊天/商品卡），忽略");
            }
            if ((hasUiCue || (!liveMarkers && !hasLiveInputQuick())) && popupLikelyOpenQuick() && popupStillOpen(false)) {
                sawOtherPopup = true;
                if (isMonthPayPopup(true) && closeMonthPayPopup()) {
                    log("[" + room.name + "] 点福袋弹出「抖音月付」，关掉后原位再点一次");
                    safeClick(tapX, tapY, 5, true);
                    pauseSleep(random(680, 920));
                    let d2 = readPopupDetail(bag ? bag.remainSec : 0);
                    if (d2.isFudai || d2.looksFudai) {
                        _lastOpenedPopup = { roomKey: room ? room.key : "", at: Date.now(), detail: d2 };
                        act("open", "弹窗已开", 1);
                        return "OK";
                    }
                } else {
                    closePopupSmart(false, false);
                }
            } else if (!d.isFudai && !d.looksFudai && offs.length === 1) {
                if (tapY > H * 0.208) {
                    // 【v37】低位没弹出：立刻在上框袋心 y=0.194H 再找一次洋红袋身，有就直接上吸补点一下
                    let altY = Math.floor(H * 0.194);
                    let dAlt = iconDensityAt(tapX, altY);
                    if (isValidBagDensity(dAlt)) {
                        offs.push([0, altY - c.y]);
                    }
                } else if (!fastWait && (Date.now() - tapAt) < 7000) {
                    // 【v43-2.3】点击被动画/浮层吞掉且原位仍见真袋 → 实时复核坐标就地补点 1 次
                    dropFrame();
                    let rp2 = refineBagPoint(c);
                    if (rp2 && isValidBagDensity(rp2)) {
                        offs.push([rp2.x - c.x, rp2.y - c.y]);
                    }
                }
            }
        }
        if (hitOther) continue;
    }
    // 【v7】只有「弹出了别的东西」才算这个位置有问题；
    //   「点了没任何弹窗」多半是网络慢/渲染慢，记失败会误伤真福袋（旧版 3 次就屏蔽 3 分钟）。
    if (!clickedAny) {
        // 【v14】一次都没点：所有候选位置都在券冷却里。跟「点了没弹出」要分开报，
        //   否则日志会让人以为点了 98 次都没反应。
        act("open", "券冷却跳过", -1);
        log("[" + (room ? room.name : "?") + "] 所有候选位置都在券冷却里，本次一次都没点");
        return "NO_POPUP";
    }
    act("open", sawOtherPopup ? "非福袋弹窗" : "开袋未弹出", -1);
    if (sawOtherPopup) {
        noteIconFail(cand.x, cand.y, false);
        // 【v10】这条路径以前一声不响（noteIconFail 前 4 次不打日志），
        //   实机表现就是「进房 5 秒又走了、日志里什么都没有」。至少留一条线索。
        if (room && (!room.lastOtherPopupLogAt || Date.now() - room.lastOtherPopupLogAt > 30000)) {
            room.lastOtherPopupLogAt = Date.now();
            log("[" + room.name + "] 点福袋弹出的是别的弹窗（不是福袋），本趟放弃开窗");
        }
    } else {
        if (cand && cand.y > H * C.iconYDeep) noteIconFail(cand.x, cand.y, true);
        log("点了福袋但弹窗没出来（可能网络/渲染慢），本次" +
            ((cand && cand.y > H * C.iconYDeep) ? "记下该低位坐标" : "不记该位置失败"));
    }
    return "NO_POPUP";
}

function findJoinButtonByBand() {
    let f = getFrame(300);
    if (!f) return null;
    if (_joinBandFrameCache.frameRef === f && _joinBandFrameCache.at === _frameAt && _frameAt > 0) {
        return _joinBandFrameCache.res;
    }
    // 【双12 + v32 加固】新版双12「一键发表评论」为橙红→正红渐变（左翼 b=20..115、中右纯红 g<=88, r-g>=148），
    //   而「请勿离开直播间」已报名禁用钮为浅粉桃渐变（g>=101, r-g<=147），且底层商品卡中段呈暗色。
    //   左翼要求 r>=195, g<=132, b<=215, r-g>=118；中右翼及中心桥接要求 r>=195, g<=88, b<=215, r-g>=148（兼容旧粉紫与双12橙红，绝不误认已报名浅粉按钮）。
    let y1 = Math.floor(H * 0.855);
    let y2 = Math.floor(H * 0.945);
    let leftXs = [0.14, 0.22, 0.28];
    let midXs = [0.38, 0.50, 0.62];
    let rightXs = [0.72, 0.78, 0.86];
    let topY = -1, botY = -1, bestCnt = 0, bestY = -1, bridgeRows = 0;
    let step = Math.max(3, Math.floor(H * 0.0035));
    for (let y = y1; y <= y2; y += step) {
        let lc = 0, rc = 0, mcPink = 0, mcValid = 0;
        for (let i = 0; i < leftXs.length; i++) {
            try {
                let c = f.pixel(Math.floor(W * leftXs[i]), y);
                let r = colors.red(c), g = colors.green(c), b = colors.blue(c);
                if (r >= 195 && g <= 132 && b <= 215 && (r - g) >= 118) lc++;
            } catch (e) { }
        }
        for (let i = 0; i < rightXs.length; i++) {
            try {
                let c = f.pixel(Math.floor(W * rightXs[i]), y);
                let r = colors.red(c), g = colors.green(c), b = colors.blue(c);
                if (r >= 195 && g <= 88 && b <= 215 && (r - g) >= 148) rc++;
            } catch (e) { }
        }
        if (lc >= 2 && rc >= 2) {
            for (let i = 0; i < midXs.length; i++) {
                try {
                    let c = f.pixel(Math.floor(W * midXs[i]), y);
                    let r = colors.red(c), g = colors.green(c), b = colors.blue(c);
                    let isPink = (r >= 195 && g <= 88 && b <= 215 && (r - g) >= 148);
                    let isWhiteTxt = (r >= 195 && g >= 180 && b >= 180);
                    if (isPink) mcPink++;
                    if (isPink || isWhiteTxt) mcValid++;
                } catch (e) { }
            }
            if (mcValid >= 2) {
                if (mcPink >= 2) bridgeRows++;
                if (topY < 0) topY = y;
                botY = y;
                let tot = lc + rc + mcPink;
                if (tot > bestCnt) { bestCnt = tot; bestY = y; }
            }
        }
    }
    let ans = null;
    if (bridgeRows >= 2 && topY > 0 && botY > topY && (botY - topY) >= Math.floor(H * 0.025)) {
        let midY = Math.floor((topY + botY) / 2);
        ans = { x: Math.floor(W * 0.5), y: midY, top: topY, bot: botY, cnt: bestCnt };
    }
    _joinBandFrameCache = { at: _frameAt, frameRef: f, res: ans };
    return ans;
}

// 【v30】统一判「底部红框『一键发表评论』按钮或未完成任务是否还在」
function hasRedJoinButton(d) {
    if (d && (d.hasTodo || d.hasCommentBtn)) return true;
    try {
        if (textContains("一键发表评论").findOnce() || descContains("一键发表评论").findOnce()) return true;
        if (textContains("一键评论").findOnce()) return true;
    } catch (e) { }
    return !!findJoinButtonByBand();
}

function clickJoinButton(d) {
    act("join", "点[一键发表评论]", 0);
    let minBtnY = Math.floor(H * 0.82);
    let maxBtnY = Math.floor(H * 0.96);
    let band = findJoinButtonByBand();
    let node = null;
    try {
        node = textContains("一键发表评论").boundsInside(0, minBtnY, W, maxBtnY).findOne(45) ||
            descContains("一键发表评论").boundsInside(0, minBtnY, W, maxBtnY).findOne(45);
        if (!node) node = textContains("一键评论").boundsInside(0, minBtnY, W, maxBtnY).findOne(25);
    } catch (e) { }
    if (node) {
        let b = node.bounds();
        log("点击[一键发表评论]（无障碍节点 Y=" + b.centerY() + "）");
        tapJoinFast(b.centerX(), b.centerY());
        return true;
    }
    if (!band && !(d && d.joinBtn && d.joinBtn.y >= minBtnY)) {
        pauseSleep(160);
        dropFrame();
        band = findJoinButtonByBand();
    }
    if (d && d.joinBtn && d.joinBtn.y >= minBtnY) {
        // 【v30】若色带中心也命中且更接近 0.905H，优先取色带中线（防 OCR 偏到边沿）
        let ty = band ? band.y : d.joinBtn.y;
        log("点击[一键发表评论]（OCR" + (band ? "+色带对齐" : " 定位") + " Y=" + ty + "）");
        tapJoinFast(Math.floor(W * 0.5), ty);
        return true;
    }
    if (band) {
        log("点击[一键发表评论]（底部实心粉翼色带定位 Y=" + band.y + "）");
        tapJoinFast(band.x, band.y);
        return true;
    }
    // 只有已确认是福袋弹窗，才允许几何兜底
    log("点击[一键发表评论]（几何兜底 50%W,90.5%H）");
    tapJoinFast(Math.floor(W * 0.5), Math.floor(H * C.joinBtnY));
    return true;
}

function clickFanClub(d) {
    for (let i = 0; i < d.items.length; i++) {
        let t = d.items[i].text;
        if (t.indexOf("加入购物粉丝团") !== -1 || t.indexOf("加入粉丝团") !== -1) {
            log("自动点击[" + t + "]（将消耗 1 抖币）");
            safeClick(d.items[i].x, d.items[i].y, 5, true);
            pauseSleep(1300);
            let sub = ocrRegion(0, Math.floor(H * 0.30), W, Math.floor(H * 0.42), 1.0);
            for (let k = 0; k < sub.length; k++) {
                let st = sub[k].text;
                if (st.indexOf("确认") !== -1 || st.indexOf("同意") !== -1 || st.indexOf("立即加入") !== -1) {
                    safeClick(sub[k].x, sub[k].y, 5, true);
                    pauseSleep(1000);
                    break;
                }
            }
            return true;
        }
    }
    return false;
}

// 【v23 删除】verifyJoined() —— v22 的「4 轮回读」专用判定（弹窗 + 胶囊双证据）。
//   v23 的报名只读一次就定论（confirmJoinOnce），守房再验一次，这个函数已零调用。
//   留着它反而会让人以为报名还有第二条校验路径。

/**
 * 【v23】弹窗是不是已经到了「开奖结束」状态？
 * 直播间偶尔会出现这种自相矛盾的画面：左上角胶囊还挂着「还有 4 分钟」，
 * 点开弹窗却已经是「00:00 / 开奖结束」—— 这是抖音自己的渲染 bug，不是插件读错。
 * 认出来就别再纠结时间，交给 markTimeBug 先离开。
 */
function isDrawEndedPopup(d) {
    if (!d) return false;
    // 【v34】只要读到了有效倒计时或还有可点红按钮/一键评论，就绝不是「开奖结束」
    if ((d.minSec || 0) > 0 || d.hasCommentBtn || d.joinBtn) return false;
    let s = String(d.full || "");
    if (s.indexOf("开奖结束") !== -1) return true;
    if (s.indexOf("本场已结束") !== -1) return true;
    if (s.indexOf("已开奖") !== -1 || s.indexOf("已结束") !== -1) return true;
    return false;
}

/**
 * 【v34】开窗首帧（280ms）疑似「开奖结束」时先等 650ms 并跑读时复查一次：
 *   防止刚换袋瞬间读到上一袋的 00:00 过渡帧就立刻判 60s 时间异常（图1根因）。
 */
function recheckDrawEndedPopup(room, bag, dInit) {
    if (!isDrawEndedPopup(dInit)) return { ended: false, d: dInit, sec: (dInit && dInit.minSec) || 0 };
    pauseSleep(650);
    dropFrame();
    let d2 = readPopupDetail(bag ? bag.remainSec : 0);
    if (hasRedJoinButton(d2)) {
        let ttR = readPopupTimeRetry(room, bag, d2);
        return { ended: false, d: ttR.d, sec: ttR.sec };
    }
    if ((d2.isFudai || d2.looksFudai) && !isDrawEndedPopup(d2)) {
        let ttLive = readPopupTimeRetry(room, bag, d2);
        return { ended: false, d: ttLive.d, sec: ttLive.sec };
    }
    let ttChk = (d2.isFudai || d2.looksFudai) ? readPopupTimeRetry(room, bag, d2) : { sec: 0, d: d2 };
    if (ttChk.sec > 0 || hasRedJoinButton(ttChk.d) || !isDrawEndedPopup(ttChk.d)) {
        return { ended: false, d: ttChk.d, sec: ttChk.sec };
    }
    return { ended: true, d: ttChk.d, sec: 0 };
}

/**
 * 【v23】时间异常：先离开，过一会儿回来重查。
 *
 * 做法：清掉时间与过期 isJoined、保留「有袋」，挂 timeBugUntil（默认 120 秒）。
 */
function markTimeBug(room, why) {
    if (!room) return;
    let cool = cfgNum("timeBugCoolSec", 120, 60, 600) * 1000;
    room.timeBugAt = Date.now();
    room.timeBugCnt = (room.timeBugCnt || 0) + 1;
    if (room.timeBugCnt >= 3) cool = Math.min(cool * room.timeBugCnt, 600000);
    room.timeBugUntil = Date.now() + cool;
    room.endAt = 0;
    room.endAtSrc = "";
    // 【v34】清掉过期 isJoined：防止 endAt=0 + isJoined=true 触发 selfSoon 2s 压缩及双开窗
    room.isJoined = false;
    room.joinedAt = 0;
    room.joinProof = "";
    room.joinWeak = false;
    room.needFanClub = false;
    room.needTime = false;
    room.hasBag = true;
    room.bagState = "REVISIT";
    room.noneUntil = room.timeBugUntil;
    log("\u26a0 [" + room.name + "] 时间异常：" + why + " \u2192 先离开，约 " +
        Math.round(cool / 1000) + " 秒后回来重查（第 " + room.timeBugCnt + " 次）");
}

/**
 * 【v23】统一写「弹窗读到的开奖时间」。
 * 为什么单独抽出来：joinFlow / judgeRoomPrize / 守房验证三处都要写同一个 room.endAt，
 *   以前三份代码各写一遍，改一处漏两处（时间异常、needTime、bagKey 就是这么漏的）。
 */
function applyPopupTime(room, sec) {
    if (!room || !(sec > 0)) return false;
    let e2 = Date.now() + sec * 1000;
    if (room.endAt <= 0) {
        room.endAt = e2;
        room.endAtSrc = "popup";
        if (!room.bagKey) room.bagKey = room.key + "#" + Math.round(room.endAt / 1000);
        log("[" + room.name + "] 从弹窗读到开奖时间 " + fmtSec(sec));
    } else {
        let oldEndAt = room.endAt;
        let diff = Math.round((e2 - oldEndAt) / 1000);
        if (Math.abs(diff) >= 3) log("[" + room.name + "] 以弹窗时间为准校正 " + diff + " 秒");
        room.endAt = e2;
        room.endAtSrc = "popup";
        if (!room.bagKey || Math.abs(e2 - oldEndAt) >= 45000) {
            room.bagKey = room.key + "#" + Math.round(e2 / 1000);
            if (Math.abs(e2 - oldEndAt) >= 45000) room.verifiedBagKey = "";
        }
    }
    room.needTime = false;
    room.visitPurpose = "";
    room.timeGapTriedAt = 0;
    room.timeGapFailAt = 0;
    room.timeGapFailCnt = 0;
    room.timeBugUntil = 0;
    room.timeBugCnt = 0;
    return true;
}

/**
 * 【v28】点「一键发表评论」专用轻点：按下就松手，只等 260ms。
 *
 * 为什么不能复用 safeClick：它每次点完固定 pauseSleep(random(480,760))，而紧随其后的
 *   confirmJoinOnce 原来还要再等 0.9~1.3 秒才读第一次 —— 两段叠起来，
 *   「点击 → 第一次读数」就要 1.4~2.1 秒，再叠上关窗那一套 1.2~2.0 秒，
 *   正好是用户量到的「报完名 3 秒才滑」。
 * 260ms 是实测按钮态开始变化的时间点（弹窗是原生控件，点击反馈很快）。
 */
function tapJoinFast(x, y) {
    let tx = Math.max(8, Math.min(W - 8, Math.floor(x) + random(-4, 4)));
    let ty = Math.max(8, Math.min(H - 8, Math.floor(y) + random(-4, 4)));
    try { press(tx, ty, random(42, 72)); } catch (e) { }
    dropFrame();
    pauseSleep(260);
}

/**
 * 【v28】点击后只读「任务区」窄带，判达成 / 未达成。
 *
 * 为什么能窄：点击前 readPopupDetail 已经把奖品、倒计时、按钮坐标全读完了，
 *   点击后唯一要问的就是「这一下点成了没有」。整条弹窗带是 0.67H（≈1290px），
 *   任务区只有 0.15H（≈290px），OCR 面积少 4 倍多，实测 600ms → 200ms 上下。
 *
 * 判据顺序不能反：
 *   ① todo（未达成/去完成/立即参与）—— 唯一该「补点」的情形；
 *   ② strong（任务已完成/请勿离开直播间/参与成功/已参与抽奖/失去抽奖资格）；
 *   ③ btn（按钮文字还在）单独返回，**不算未达成**：
 *      按钮消失有 0.5~2 秒延迟，旧版把它当未达成 → 0.9 秒时又点一次、再等 1.3 秒，
 *      白烧 2 秒多，这也是「要等 3 秒」的另一半原因。
 */
function readJoinStateFast(btnY) {
    let cy = (btnY > 0) ? btnY : Math.floor(H * C.joinBtnY);
    let top = Math.max(Math.floor(H * C.popupTop), Math.floor(cy - H * 0.075));
    let bot = Math.min(H - 2, Math.floor(cy + H * 0.080));
    let items = ocrRegion(0, top, W, Math.max(80, bot - top), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    full = full.replace(/[\s\u00a0\u3000]+/g, "");
    let todo = (full.indexOf("未达成") !== -1 || full.indexOf("去完成") !== -1 ||
        full.indexOf("立即参与") !== -1);
    let strong = (full.indexOf("任务已完成") !== -1 || full.indexOf("请勿离开直播间") !== -1 ||
        full.indexOf("参与成功") !== -1 || full.indexOf("已参与抽奖") !== -1 ||
        full.indexOf("失去抽奖资格") !== -1);
    let btn = (full.indexOf("一键发表评论") !== -1 || full.indexOf("发表评论") !== -1);
    return { text: full, todo: todo, strong: strong, btn: btn, items: items };
}

/**
 * 【v28】点完「一键发表评论」只读一次就定论 —— v23 的策略 + v28 的提速。
 *
 * 为什么可以「读不到就按成功」（v21 全天 196 次报名里 114 次栽在这）：
 *   ① 点之前已经确认弹窗里真有「一键发表评论」，点击必中；
 *   ② 点完抖音会先关掉福袋弹窗、弹出发评论的输入框 —— 紧接着那 1~2 秒读到的
 *      是输入框，不是福袋（isFudai=false）。旧版把「读不到」当「没报上」，
 *      白关窗重开一次（约 10 秒）；
 *   ③ 真没点上也不会漏：守房时剩余 >30 秒会开窗验证一次，那时补报完全来得及。
 *
 * 时间线（从按下按钮起算，目标 ≤1.5 秒就能滑走）：
 *   0.26s（tapJoinFast）+ joinConfirmMs(0.60) → 第 1 次窄带读（~0.2s）
 *     ├ 命中 strong → 成功（此刻约 1.0 秒，交给 closeJoinPopupFast 关窗）
 *     ├ 明确 todo   → 补点一次（真没点上必须补），补点后仍 todo 才判失败
 *     └ 都没读到    → 再给 0.35 秒读第 2 次
 *          ├ 命中 strong → 成功（此刻约 1.6 秒）
 *          └ 仍没读到    → 按成功（漏了由守房验证补）
 *
 * 与 v23 的差别只有两处：读的地方窄了（只读任务区），等待短了
 *   （不再「等 1 秒 → 整条弹窗 OCR → 再等 1 秒」）。
 *
 * 返回 { ok, strong, assumed }：
 *   strong=true   读到「任务已完成 / 请勿离开直播间」
 *   assumed=true  读不到（输入框盖住 / 弹窗正在淡出 / 抖音自己关了），按成功处理
 *   ok=false      明确读到「未达成」且补点后仍未达成 → 真的没点上
 */
function confirmJoinOnce(room, bag, attempt, dPre) {
    let btnY = (dPre && dPre.joinBtn && dPre.joinBtn.y > 0) ? dPre.joinBtn.y : Math.floor(H * C.joinBtnY);
    pauseSleep(cfgNum("joinConfirmMs", 380, 180, 1200));

    if (detectProductOverlay(false)) {
        escapeProductOverlay("报名回读时见商品浮层");
        return { ok: false, strong: false, assumed: false, taps: 1 };
    }
    let band1 = findJoinButtonByBand();
    let nBtn = null, nDone = null, nTodo = null, nBagModal = null;
    try {
        nBtn = textContains("一键发表评论").findOnce() || descContains("一键发表评论").findOnce() ||
            textContains("一键评论").findOnce();
        nDone = textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, H).findOnce() ||
            textContains("请勿离开直播间").findOnce() || textContains("已参与抽奖").findOnce();
        nTodo = textContains("未达成").boundsInside(0, Math.floor(H * 0.45), W, H).findOnce();
        nBagModal = textContains("超级福袋").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.70)).findOnce();
    } catch (e) { }

    // 【v39 零 OCR 秒放行】红按钮与弹窗节点全退、且直播底栏「说点什么」已露面 → 抖音已自动关窗，直接放行滑走
    if (!band1 && !nBtn && !nDone && !nTodo && !nBagModal && hasLiveInputQuick()) {
        log("点击后弹窗与红按钮已秒退（零OCR快检）→ 按成功");
        return { ok: true, strong: false, assumed: true, taps: 1, popupClosed: true };
    }
    if (nDone && !nTodo && !band1 && !nBtn) {
        return { ok: true, strong: true, assumed: false, taps: 1, verifiedByJoin: true };
    }

    let s1 = readJoinStateFast(btnY);
    if (detectProductOverlay(false)) {
        escapeProductOverlay("报名回读时见商品浮层");
        return { ok: false, strong: false, assumed: false, taps: 1 };
    }
    band1 = findJoinButtonByBand();
    if (s1.strong && !s1.todo && !band1) {
        return { ok: true, strong: true, assumed: false, taps: 1, verifiedByJoin: true };
    }
    // 【v39 砍掉多余二次 OCR】首轮已确认无 todo/btn/红按钮色带 → 弹窗已关/淡出，直接按成功滑走，不再白等 350ms + 再跑一轮 OCR
    if (!s1.todo && !s1.btn && !band1) {
        let modalStill = !!(s1.strong || nDone || nBagModal);
        log("点击后弹窗与红按钮均已消退 → 按成功");
        return { ok: true, strong: !!s1.strong, assumed: !s1.strong, taps: 1, popupClosed: !modalStill };
    }

    // 红按钮/未达成确实还在 → 稍等 260ms 看动画是否完成，还在才补点一次中心
    let popupAlive1 = !!(s1.todo || s1.btn || s1.strong || (!hasLiveInputQuick() && joinPopupStillOpen()));
    if ((s1.todo || s1.btn || band1) && popupAlive1) {
        if (!s1.todo && band1) {
            pauseSleep(260);
            dropFrame();
            if (detectProductOverlay(false)) {
                escapeProductOverlay("补点等待期见商品浮层");
                return { ok: false, strong: false, assumed: false, taps: 1 };
            }
            band1 = findJoinButtonByBand();
            let s1b = readJoinStateFast(btnY);
            if (!band1 && s1b.strong && !s1b.todo) {
                return { ok: true, strong: true, assumed: false, taps: 1, verifiedByJoin: true };
            }
            if (!s1b.todo && !s1b.btn && !band1) {
                log("点击后弹窗与红按钮均已消退 → 按成功");
                return { ok: true, strong: !!s1b.strong, assumed: !s1b.strong, taps: 1, popupClosed: !s1b.strong };
            }
            s1 = s1b;
            popupAlive1 = !!(s1.todo || s1.btn || s1.strong || (!hasLiveInputQuick() && joinPopupStillOpen()));
        }
        if ((s1.todo || s1.btn || band1) && popupAlive1 && !hasLiveInputQuick()) {
            log("第 " + attempt + " 次：点完红按钮/「未达成」仍在 → 补点中心(" +
                (band1 ? ("Y=" + band1.y) : "几何") + ")");
            act("join", "红框仍在 → 补点", 0);
            if (band1) tapJoinFast(band1.x, band1.y);
            else clickJoinButton(dPre);
            pauseSleep(420);
            if (detectProductOverlay(false)) {
                escapeProductOverlay("补点后误入商品浮层");
                return { ok: false, strong: false, assumed: false, taps: 2 };
            }
            let s2 = readJoinStateFast(band1 ? band1.y : btnY);
            let band2 = findJoinButtonByBand();
            if (s2.todo || band2) {
                log("第 " + attempt + " 次：补点后" + (band2 ? "红按钮仍在" : "仍未达成") + " → 判本次失败");
                return { ok: false, strong: false, assumed: false, taps: 2 };
            }
            if (s2.strong) log("第 " + attempt + " 次：补点后确认已报名（任务已完成）");
            else log("第 " + attempt + " 次：补点后弹窗与红按钮均已消退 → 按成功");
            return { ok: true, strong: !!s2.strong, assumed: !s2.strong, taps: 2, popupClosed: !s2.strong, verifiedByJoin: !!s2.strong };
        }
    }

    log("点击后弹窗与红按钮均已消退 → 按成功");
    return { ok: true, strong: false, assumed: true, taps: 1, popupClosed: true };
}

function joinFlow(room, bag, dPreOpened) {
    room.flowCount = (room.flowCount || 0) + 1;
    if (!bag && !dPreOpened) bag = waitBagInRoom(room);
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("\u25b6 开始报名 [" + room.name + "] 剩余 " + fmtSec(rem) + " 奖品:" + (room.prizeText || "未知") + "（第 " + room.flowCount + " 轮）");
    act("join", "报名 " + shortName(room.name), 0);

    // 【v23】最多 2 轮：第 1 轮用现成坐标（或复用 judgeRoomPrize 已打开的弹窗），第 2 轮强制重新找坐标。
    for (let attempt = 1; attempt <= 2; attempt++) {
        waitIfPaused();

        let d = null;
        if (attempt === 1 && dPreOpened) {
            d = dPreOpened;
        } else {
            let opened = ensurePopupOpen(room, attempt === 1 ? bag : null);
            if (opened === "COUPON") continue;
            if (opened !== "OK") {
                log("第 " + attempt + " 次：弹窗没打开（" + opened + "）" +
                    (attempt < 2 ? "，等 1.2 秒重试" : "，放弃本轮"));
                if (attempt < 2) { pauseSleep(1200); dropFrame(); }
                continue;
            }
            d = consumeOpenedPopupDetail(room, bag ? bag.remainSec : 0);
        }
        // 【v7】弹窗只要打开了，就先记「这间房确实有袋」——后面哪怕时间没读到，
        // 也不能退回「未知」，否则调度器会以为这间房没袋。
        room.hasBag = true;
        room.bagSeenAt = Date.now();
        if (room.bagState !== "SEEN") { room.bagState = "SEEN"; room.lastSeenAt = Date.now(); }

        if (!d.isFudai && !d.looksFudai) {
            log("第 " + attempt + " 次：不是福袋弹窗，关闭");
            closePopup();
            pauseSleep(400);
            continue;
        }

        // 【v34】首帧疑似「开奖结束」时先等 650ms 二次读时确认，防换袋过渡帧误判
        if (isDrawEndedPopup(d)) {
            let re = recheckDrawEndedPopup(room, bag, d);
            d = re.d;
            if (re.ended) {
                markTimeBug(room, "弹窗已「开奖结束 00:00」，但左上角还挂着袋");
                closePopup();
                return false;
            }
        }

        // 【v7】倒计时行可能晚 1~2 秒才渲染 → 若弹窗时间还没拿稳则重读
        if (!(room.endAt > Date.now() + 5000 && room.endAtSrc === "popup")) {
            let tt = readPopupTimeRetry(room, bag, d);
            d = tt.d;
            if (tt.sec > 0) {
                applyPopupTime(room, tt.sec);
                act("time", "读时 " + fmtSec(tt.sec), 1);
            } else {
                act("time", "倒计时没读到", -1);
                room.needTime = true;
                room.endAtSrc = room.endAtSrc || "";
                log("[" + room.name + "] 已确认有福袋，但弹窗倒计时没读出来（标记「有袋·时间未知」）");
                markTimeGapFail(room, "弹窗倒计时没读出来");
            }
        }

        // 【v30】只有「弹窗强已参与(任务已完成/请勿离开直播间)」且「底部红块完全不存在」才允许跳过点击！
        if (d.joined && !hasRedJoinButton(d)) {
            if (d.joinedStrong) {
                log("[" + room.name + "] 弹窗确认「任务已完成/请勿离开」且无红按钮 → 已报名，不重复点击");
                act("join", "已报名·跳过点击", 1);
                room.isJoined = true;
                room.joinedAt = room.joinedAt || Date.now();
                room.joinWeak = false;
                room.joinProof = "strong";
                if (room.endAtSrc === "popup") markRoomBagVerified(room);
                countJoinOnce(room, "弹窗回读：任务已完成");
                closeJoinPopupFast();
                return true;
            }
            log("[" + room.name + "] 弹窗仅见弱证据「已参与」(无任务已完成字样) → 保险起见按未报名继续");
        } else if (d.joined && hasRedJoinButton(d)) {
            log("[" + room.name + "] 弹窗虽含「已参与」但红按钮/未达成仍在 → 绝不跳过，立即点击报名");
        }

        if (room.prizeOK === null && storage.get("onlyTargetPrize", true)) {
            let src2 = d.prizeText || d.full;
            let j2 = judgePrize(src2);
            room.prizeOK = j2.target;
            room.prizeText = (d.prizeText || "").slice(0, 24);
            log("[" + room.name + "] 报名前奖品判定 " + (j2.target ? "\u2705目标" : "\u274c非目标") + " | " + j2.reason + " | " + room.prizeText);
            if (!j2.target) {
                closePopup();
                log("[" + room.name + "] 非鱼竿福袋，放弃报名");
                return false;
            }
        }

        let fcMode = storage.get("fanClubMode", "off");
        if (d.fanClubBtn) {
            if (fcMode === "auto") {
                clickFanClub(d);
                let d2 = readPopupDetail(bag ? bag.remainSec : 0);
                if (d2.joined && !(d2.isFudai && d2.hasTodo)) {
                    room.isJoined = true;
                    room.joinedAt = Date.now();
                    room.joinWeak = !d2.joinedStrong;
                    room.joinProof = d2.joinedStrong ? "strong" : "weak";
                    if (d2.joinedStrong && room.endAtSrc === "popup") markRoomBagVerified(room);
                    countJoinOnce(room, "加入粉丝团后回读已报名");
                    closePopup();
                    return true;
                }
                d = d2;
            } else if (!d.hasCommentBtn) {
                // 粉丝团是唯一障碍（弹窗里没有“一键发表评论”），当前策略又是不花钱 → 跳过
                log("该福袋只能靠加入粉丝团完成，当前策略=跳过 \u2192 放弃本房");
                room.needFanClub = true;
                closePopup();
                return false;
            } else {
                log("弹窗含粉丝团任务，但仍有「一键发表评论」\u2192 先按评论完成");
            }
        }

        let tJ = Date.now();
        let prevJoinSnap = {
            isJoined: room.isJoined,
            joinedAt: room.joinedAt,
            joinWeak: room.joinWeak,
            joinProof: room.joinProof
        };
        clickJoinButton(d);
        // 【v39】点下红按钮后浮窗立刻先标「已报」（若极少数确认失败再回滚）
        room.isJoined = true;
        room.joinedAt = Date.now();
        room.joinWeak = true;
        room.joinProof = "assume";
        if (!room.bagKey) room.bagKey = room.key + "#" + Math.round((room.endAt || Date.now()) / 1000);
        try { renderFloaty(false); } catch (e) { }

        let cj = confirmJoinOnce(room, bag, attempt, d);
        if (cj.ok) {
            room.isJoined = true;
            room.joinedAt = Date.now();
            room.joinWeak = !cj.strong;
            room.joinProof = cj.strong ? "strong" : (cj.assumed ? "assume" : "weak");
            if (cj.strong && room.endAtSrc === "popup") markRoomBagVerified(room);
            room.timeGapFailAt = 0;
            room.timeGapFailCnt = 0;
            countJoinOnce(room, cj.strong ? "点击后确认：任务已完成" :
                (cj.assumed ? "点击后确认（按成功）" : "点击后确认"));
            act("join", cj.strong ? "报名成功·任务已完成" :
                (cj.assumed ? "已点报名" : "报名成功"), 1);
            // 【v34】已确认弹窗与红按钮均已消退时，只做 25ms 节点快查，不再盲点空白并跑 9 秒重关
            if (!cj.popupClosed || popupBlockingQuick()) closeJoinPopupFast();
            log("\u26a1 [" + room.name + "] 报名+关窗 " + ((Date.now() - tJ) / 1000).toFixed(1) +
                " 秒" + (cj.assumed ? "（快判按成功）" : ""));
            return true;
        }
        room.isJoined = prevJoinSnap.isJoined;
        room.joinedAt = prevJoinSnap.joinedAt;
        room.joinWeak = prevJoinSnap.joinWeak;
        room.joinProof = prevJoinSnap.joinProof;
        try { renderFloaty(false); } catch (e) { }
        log("第 " + attempt + " 次：补点后仍「未达成」，关窗重开确认");
        act("join", "报名失败·未达成", -1);
        closePopup();
        pauseSleep(400);
    }

    log("\u26a0 [" + room.name + "] 2 轮都没报上，记为待补报（不计数），25 秒后再试");
    act("join", "2 轮没报上", -1);
    room.joinFailedAt = Date.now();
    return false;
}

// ==================== 9. 奖品判定 ====================

const PRIZE_BLACK_BASE = ["竿包", "杆包", "竿袋", "杆袋", "竿架", "杆架", "支架", "炮台", "抄网", "鱼护",
    "护包", "浮漂", "漂盒", "鱼线", "线组", "主子线", "鱼钩", "饵料", "小药", "钓椅",
    "钓凳", "钓伞", "钓箱", "钓台", "竿稍", "竿梢", "漂座", "铅皮", "八字环", "鱼桶",
    "鱼篓", "毛巾", "手套", "袖套", "帽子", "防晒", "眼镜", "水杯", "头灯", "夜钓灯",
    "鸡蛋", "大米", "白酒", "洗衣液", "雨衣", "雨伞", "坐垫", "椅子", "鱼饵", "窝料",
    "饵", "钩", "伞", "包"];

const PRIZE_STRONG = ["钓竿", "鱼竿", "手竿", "台钓竿", "综合竿", "大物竿", "鲤竿", "鲫竿",
    "战斗竿", "路亚竿", "海竿", "矶竿", "筏竿", "中通竿", "并继竿", "振出竿",
    "溪流竿", "前打竿", "谷麦竿", "长节竿", "短节竿", "轻量竿", "超轻竿", "高碳竿"];

const PRIZE_RE = /(钓|鱼|手|台|鲤|鲫|综|大物|战斗|路亚|海|矶|筏|中通|并继|振出|溪流|前打|谷麦|长节|短节|轻量|超轻|高碳|巨物|黑坑|竞技|野钓)(竿|杆)/;

function normalizePrize(t) {
    let s = String(t || "");
    s = s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 65248);
    });
    s = s.replace(/[杆笮竽筀]/g, "竿");
    s = s.replace(/[：:，,。.、;；!！?？\-—_~·|\\/()（）\[\]【】"'“”‘’<>]/g, "");
    s = s.replace(/\s+/g, "");
    return s;
}

function judgePrize(prizeText) {
    let raw = String(prizeText || "");
    let s = normalizePrize(raw);
    let res = { target: false, reason: "", hit: "", text: raw };

    if (s.length < 1) {
        if (storage.get("unknownAsTarget", true)) { res.target = true; res.reason = "未读到奖品 → 按目标处理"; }
        else res.reason = "未读到奖品 → 跳过";
        return res;
    }

    // 黑名单：整词剔除后再判定（避免「竿包」被当成「竿」）
    let blacks = [];
    for (let i = 0; i < PRIZE_BLACK_BASE.length; i++) blacks.push(PRIZE_BLACK_BASE[i]);
    let extraB = String(storage.get("prizeBlackWords", "") || "").split(/[,，]/);
    for (let i = 0; i < extraB.length; i++) {
        let e = normalizePrize(extraB[i]);
        if (e.length >= 1) blacks.push(e);
    }
    let cleaned = s;

    // 中文商品名把「品类词」放在结尾：结尾是配件 → 一定不是鱼竿
    // 例：「鱼竿支架」「汉鼎竿包」「钓伞」「鱼护」都要判死，避免被前半段的「鱼竿」带偏
    let tailAcc = "";
    for (let i = 0; i < blacks.length; i++) {
        let b = blacks[i];
        if (!b) continue;
        if (s.length >= b.length && s.slice(s.length - b.length) === b) {
            if (b.length > tailAcc.length) tailAcc = b;
        }
    }
    if (tailAcc) {
        res.reason = "结尾是配件[" + tailAcc + "]";
        return res;
    }

    for (let i = 0; i < blacks.length; i++) {
        let b = blacks[i];
        if (b && cleaned.indexOf(b) !== -1) cleaned = cleaned.split(b).join("|");
    }

    // 白名单（用户自定义，>=2 字）
    let whites = [];
    let extraW = String(storage.get("prizeWhiteWords", "") || "").split(/[,，]/);
    for (let i = 0; i < extraW.length; i++) {
        let e = normalizePrize(extraW[i]);
        if (e.length >= 2) whites.push(e);
    }

    let segs = cleaned.split("|");
    for (let i = 0; i < segs.length; i++) {
        let seg = segs[i];
        if (!seg || seg.length < 1) continue;

        for (let k = 0; k < PRIZE_STRONG.length; k++) {
            if (seg.indexOf(PRIZE_STRONG[k]) !== -1) {
                res.target = true; res.hit = PRIZE_STRONG[k]; res.reason = "命中强词[" + PRIZE_STRONG[k] + "]";
                return res;
            }
        }
        for (let k = 0; k < whites.length; k++) {
            if (seg.indexOf(whites[k]) !== -1) {
                res.target = true; res.hit = whites[k]; res.reason = "命中自定义词[" + whites[k] + "]";
                return res;
            }
        }
        let m = seg.match(PRIZE_RE);
        if (m) {
            res.target = true; res.hit = m[0]; res.reason = "命中结构[" + m[0] + "]";
            return res;
        }
    }

    // 弱命中：剔除黑名单后仍残留独立的“竿”字
    if (storage.get("weakRodAsTarget", true)) {
        for (let i = 0; i < segs.length; i++) {
            if (segs[i] && segs[i].indexOf("竿") !== -1) {
                res.target = true; res.hit = "竿(弱)"; res.reason = "弱命中[单个竿字]";
                return res;
            }
        }
    }

    res.reason = "非目标";
    return res;
}

// ==================== 10. 房间模型与福袋状态 ====================

function newRoom(name, pos) {
    let nm = cleanName(name) || name;
    return {
        name: nm,
        key: roomKey(nm),
        pos: pos,
        bagKey: "",
        endAt: 0,
        endAtSrc: "",            // 开奖时间来源："popup"=弹窗「后开奖」(权威) / "pill"=左上角胶囊(仅粗估)
        joinTargetSec: 0,
        prizeOK: null,
        prizeText: "",
        bagState: "UNKNOWN",     // UNKNOWN=还没看过 / SEEN=有袋在倒计时 / REVISIT=刚开奖待回访新袋 / NONE=确认没有
        noneUntil: 0,
        isJoined: false,
        joinedAt: 0,
        joinProof: "",
        joinWeak: false,
        verifiedBagKey: "",
        verifyFailAt: 0,
        countedBagKey: "",
        winBagKey: "",
        needFanClub: false,
        joinFailedAt: 0,
        flowCount: 0,
        couponXs: [],
        visitCount: 0,
        lastCheckedAt: 0,
        lastSeenAt: 0,
        drewAt: 0,
        rushFailUntil: 0,      // 【v5】赶场滑不过去的冷却，避免每轮都重试刷屏
        // 【v7】把「有袋」和「有时间」拆开记：
        //   弹窗确认是福袋就算 hasBag（哪怕倒计时没读到），悬浮窗显示「有袋·时间未知⚠」，
        //   调度器把它当「待补时间」优先回访 —— 不再因为 endAt=0 就退回「未知」。
        hasBag: false,
        bagSeenAt: 0,
        needTime: false,
        // 【v7】「专门去登记时间」的到访标记与失败冷却：
        //   旧版到访等 12 秒（实测出袋要 12~15 秒）→ 读不到 → 回原房 → 45~90 秒后又来，
        //   于是 2↔3 号房无限来回。现在失败一次冷却 120 秒，且等袋给到 18 秒。
        visitPurpose: "",
        timeGapTriedAt: 0,
        timeGapFailAt: 0,
        // 【v16】连续失败次数：用来区分「真没袋」（3 次后拉长到 240 秒）
        //   和「有袋但读不到倒计时」（永远 50 秒就再试，因为随时可能开奖）
        timeGapFailCnt: 0,
        // 【v8】「前往失败」冷却：travelTo 没到位（滑动被弹窗吃掉/落点偏了/方向搞反）
        //   时，v7 只给「赶开奖」挂了 12 秒冷却，普通 GO 完全没有 —— 于是 chooseNext
        //   下一轮又挑同一间，形成「滑过去→没到→回原房→又滑过去」的死循环。
        navFailUntil: 0,
        // 【v9】关注流房间变少后的边界处理（详见文件头）：
        //   tailAt      —— 下滑翻不动页 = 物理确认「本房后面没有关注房」，强刷直接上滑
        //   refreshCnt  —— 开奖后强刷次数，2 次仍无新袋就停手挂回访，别把时间烧在一间房
        //   closed      —— 主播已下播/房间已关闭，从 order 摘掉，不再巡查
        tailAt: 0,
        refreshCnt: 0,
        closed: false,
        closedAt: 0,
        inFeedSlot: true,     // 【v36】该槽位是否还在抖音上下滑动流中占物理一格
        isTarget: true,       // 【1分钟版】是否为本局目标守候房（false = 路标过路房）
        manualTarget: false,  // 用户点「选」设为目标
        manualExclude: false, // 用户点「选」移出目标
        pinnedTarget: false,  // 开局房/手选房保护，优先不被顶替
        manualSelectAt: 0,
        lastManualVerifyAt: 0
    };
}

function findRoomByName(name) {
    if (!name) return null;
    for (let i = 0; i < rooms.length; i++) {
        if (sameShop(name, rooms[i].name)) return rooms[i];
    }
    return null;
}

function getOrCreateRoom(name, pos) {
    let r = findRoomByName(name);
    if (r) {
        if (pos >= 0) r.pos = pos;
        // 【v9】之前判过「已关闭」，现在又能读到店名 → 主播重新开播了，恢复巡查。
        if (r.closed) {
            log("[" + r.name + "] 重新开播，恢复巡查");
            clearClosedBadge(r.name);
            r.closed = false;
            r.closedAt = 0;
            r.inFeedSlot = true;
            r.bagState = "UNKNOWN";
            r.lastCheckedAt = 0;
            r.navFailUntil = 0;
            r.navFailCnt = 0;
            r.tailAt = 0;
            r.refreshCnt = 0;
        }
        return r;
    }
    if (isJunkTitleLabel(name)) {
        let nowJ = Date.now();
        if (nowJ - lastJunkTitleLogAt > 30000) {
            lastJunkTitleLogAt = nowJ;
            log("⚠ 拒绝把「" + name + "」当房间（像店铺标签/功能入口，不像店名）");
        }
        return newRoom(name, pos);
    }
    r = newRoom(name, pos);
    if (hasTargetFilter()) {
        r.isTarget = matchesAnyTargetKeyword(r.name);
    } else {
        r.isTarget = (activeTargetCount() < maxTargetCount());
    }
    rooms.push(r);
    return r;
}

function indexInOrder(name) {
    if (!name) return -1;
    for (let i = 0; i < order.length; i++) {
        if (sameShop(name, order[i])) return i;
    }
    return -1;
}

/** 【v36】order[] 里仍在直播的房间数（不含保留占位的已下播房） */
function activeOrderCount() {
    let n = 0;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r || !r.closed) n++;
    }
    return n;
}

/** 【v36】从 fromIdx 到 toIdx 在抖音关注流里物理占用的有效滑动步数（跳过流内已移除的下播槽位） */
function travelStepCount(fromIdx, toIdx) {
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return 0;
    let lo = Math.min(fromIdx, toIdx), hi = Math.max(fromIdx, toIdx);
    let steps = 0;
    for (let i = lo + 1; i <= hi; i++) {
        let nm = order[i];
        let r = nm ? findRoomByName(nm) : null;
        if (r && r.closed && r.inFeedSlot === false) continue;
        steps++;
    }
    return Math.max(1, steps);
}

function syncOrder(seen, d, singleStep, expectedPrevPos) {
    if (!seen) return;
    d = d || 1;
    if (order.length === 0) {
        if (!isPlausibleTitle(seen)) { log("⚠ syncOrder 拒绝入册「" + seen + "」（不像店名）"); return; }
        order.push(seen); curPos = 0; curName = seen; return;
    }
    if (curPos >= 0 && curPos < order.length && sameShop(seen, order[curPos])) {
        order[curPos] = seen; curName = seen; return;
    }
    let idx = indexInOrder(seen);
    if (idx !== -1) {
        // 【v36 防误杀 + 原位标已下播】：
        //   只有当「紧前确认过 curPos == expectedPrevPos（若传入）」且中间只跳过最多 1 间活跃房时，
        //   才把它标为 closed + inFeedSlot=false（原位保留不移除！）；
        //   绝不再把连续跳 2~4 间（转场失步后的重对齐）一口气误标成 4 间同时下播（图5根因）。
        let gapReliable = (typeof expectedPrevPos !== "number") || (curPos === expectedPrevPos);
        if (singleStep && curPos >= 0 && gapReliable) {
            let lo = Math.min(curPos, idx), hi = Math.max(curPos, idx);
            let liveBetween = [];
            for (let k = lo + 1; k < hi; k++) {
                let rk = findRoomByName(order[k]);
                if (rk && rk.closed) {
                    rk.inFeedSlot = false;
                } else {
                    liveBetween.push(order[k]);
                }
            }
            if (liveBetween.length === 1 && !sameShop(liveBetween[0], seen)) {
                markDroppedFromOrder(liveBetween[0], "单步切房跳过缺口", false);
            } else if (liveBetween.length >= 2) {
                log("⚠ 单步定位落差达 " + liveBetween.length + " 间（防误伤），仅校准位置不做批量下播");
            }
        }
        curPos = idx;
        curName = seen;
        return;
    }
    if (curPos < 0) {
        if (!isPlausibleTitle(seen)) { log("⚠ syncOrder 拒绝入册「" + seen + "」（不像店名）"); return; }
        order.push(seen); curPos = order.length - 1; curName = seen; return;
    }

    if (!isPlausibleTitle(seen)) {
        log("⚠ syncOrder 拒绝入册「" + seen + "」（不像店名），order 保持 " + order.length + " 间");
        return;
    }

    if (d > 0) {
        let at = curPos + 1;
        if (at < order.length) {
            if (!sameShop(order[at], seen)) {
                log("位置 " + (at + 1) + " 的房间变化: " + order[at] + " → " + seen);
                order[at] = seen;
            }
        } else order.push(seen);
        curPos = at;
    } else {
        order.splice(curPos, 0, seen);
    }
    curName = seen;
}

// 清掉 order 里不像店名的假记录（例如启动时误读到 AutoJs 界面产生的），并修正游标
function compactOrder() {
    let removed = 0;
    for (let i = order.length - 1; i >= 0; i--) {
        if (isPlausibleTitle(order[i])) continue;
        log("清掉无效房间记录: " + order[i]);
        order.splice(i, 1);
        if (curPos > i) curPos--;
        else if (curPos === i) curPos = -1;
        removed++;
    }
    if (removed > 0 && curName && !isPlausibleTitle(curName)) curName = "";
    return removed;
}

/**
 * 【v36】把流内已消失/跳过的房间标记为「已下播」(closed=true, inFeedSlot=keepInFeed)，
 * 同时保留它在 order[] 的原位置（序号与行位不变，浮窗在原行显示「已下播」）。
 */
function allTargetKeywordsMatchedOrClosed() {
    let kws = getTargetKeywords();
    if (!kws.length) return true;
    for (let i = 0; i < kws.length; i++) {
        let foundAny = false;
        for (let j = 0; j < rooms.length; j++) {
            if (roomMatchesKeyword(rooms[j].name, kws[i])) { foundAny = true; break; }
        }
        if (!foundAny) return false;
    }
    return true;
}

function markDroppedFromOrder(name, why, keepInFeed) {
    if (!name) return false;
    let r = findRoomByName(name);
    if (!r) r = getOrCreateRoom(name, indexInOrder(name));
    if (!r) return false;
    let firstClose = !r.closed;
    r.closed = true;
    r.closedAt = r.closedAt || Date.now();
    r.inFeedSlot = !!keepInFeed;
    r.bagState = "CLOSED";
    r.endAt = 0;
    r.endAtSrc = "";
    r.isJoined = false;
    r.joinedAt = 0;
    r.needTime = false;
    r.hasBag = false;
    r.visitPurpose = "";
    r.timeGapTriedAt = 0;
    r.refreshCnt = 0;
    if (indexInOrder(r.name) === -1) addClosedBadge(r.name, true);
    noteRecentClosedName(r.name);
    if (firstClose) {
        log("[" + r.name + "] 标记「已下播」（原位保留，" + (why || "流内消失") +
            "｜活跃 " + activeOrderCount() + "/" + order.length + " 间）");
    }
    if ((activeOrderCount() === 0 && order.length > 0) || (targetOrderRooms().length > 0 && activeTargetCount() === 0 && allTargetKeywordsMatchedOrClosed())) finishNoRooms("目标直播间已全部关闭");
    return true;
}

/**
 * 【v36】物理撞墙时的安全边界收缩：
 *   - 上滑撞到顶部边界（hitDir<0）若边界外有多于 1 间活跃房，严禁一口气全标已下播（防止像 15:29:53 那样把前 4 间全灭），改触发自动重整顺序！
 *   - 真正确认仅 1~2 间边界房已下播时，原位保留槽位并标「已下播」(inFeedSlot=false)。
 */
function trimOrderAtBoundary(boundaryName, hitDir, targetName, why) {
    let bi = boundaryName ? indexInOrder(boundaryName) : -1;
    if (bi === -1) return { trimmed: 0, targetDropped: false };

    let candidates = [];
    let liveCnt = 0;
    if (hitDir > 0) {
        for (let i = bi + 1; i < order.length; i++) {
            let r = findRoomByName(order[i]);
            candidates.push(order[i]);
            if (!r || !r.closed) liveCnt++;
        }
    } else if (hitDir < 0) {
        for (let i = 0; i < bi; i++) {
            let r = findRoomByName(order[i]);
            candidates.push(order[i]);
            if (!r || !r.closed) liveCnt++;
        }
    }

    // 防误杀闸门：顶部边界出现 >=2 间，或底部一次性出现 >=3 间活跃房在边界外 → 多半是游标飘了，不准批量关闭
    let maxSafe = (hitDir < 0) ? 1 : 2;
    if (liveCnt > maxSafe) {
        log("⚠ 边界(" + (hitDir > 0 ? "到底" : "到顶") + ")外仍有 " + liveCnt +
            " 间记录（不批量标下播，改请求重整顺序）");
        if (!needOrderResync && Date.now() - lastResyncAt > 45000) {
            needOrderResync = (hitDir < 0 ? "顶" : "底") + "部边界位置偏离(" + liveCnt + "间)";
            resyncFromTop = (hitDir < 0);
        }
        return { trimmed: 0, targetDropped: false };
    }

    if (hitDir > 0) {
        patrolTailAt = Date.now();
        patrolInitial = false;
        let br = findRoomByName(boundaryName);
        if (br && !br.tailAt) br.tailAt = Date.now();
    }

    let targetDropped = false;
    let marked = 0;
    for (let i = 0; i < candidates.length; i++) {
        if (targetName && sameShop(candidates[i], targetName)) targetDropped = true;
        let rk = findRoomByName(candidates[i]);
        if (rk && rk.closed) rk.inFeedSlot = false;
        else if (markDroppedFromOrder(candidates[i], why || (hitDir > 0 ? "底部边界收缩" : "顶部边界收缩"), false)) marked++;
    }
    curPos = indexInOrder(boundaryName);
    if (curPos !== -1) curName = order[curPos];
    if (marked > 0) {
        log("⛔ 边界确认（" + (hitDir > 0 ? "到底" : "到顶") + "）：原位保留并标为已下播 " +
            marked + " 间（现活跃 " + activeOrderCount() + "/" + order.length + " 间）");
    }
    return { trimmed: marked, targetDropped: targetDropped };
}

function joinWindowOf(room) {
    // 【v1 改版】默认「进房即报名」，没有窗口限制，只要读到目标福袋就报。
    // 只有手动关掉「进房即报名」才回退到 40~55 秒的压哨窗口。
    if (storage.get("immediateJoin", true)) return 999999;
    if (!room.joinTargetSec || room.joinTargetSec <= 0) {
        let a = parseInt(storage.get("joinMinSec", 40), 10) || 40;
        let b = parseInt(storage.get("joinMaxSec", 55), 10) || 55;
        if (a > b) { let t = a; a = b; b = t; }
        room.joinTargetSec = random(a, b);
    }
    return room.joinTargetSec;
}

/**
 * 记录/校时一个福袋的开奖时间。
 * src: "popup" = 点开弹窗读到的「XX:XX 后开奖」（唯一权威）
 *      "pill"  = 左上角胶囊倒计时（只做粗估，误差实测 3~60 秒）
 *
 * 【核心规则】同一袋只要被弹窗确认过，胶囊就再也改不动它的时间。
 * 胶囊偏早会让脚本以为「还早」而错过压哨，偏晚会让脚本白等；
 * 弹窗时间和真实开奖差不到 1 秒，所以只认弹窗。
 */
function syncBag(room, endAt, src) {
    let now = Date.now();
    src = src || "pill";
    if (!endAt || endAt <= now) return false;
    // 倒计时离谱（超过 45 分钟）→ 当作识别错误
    if (endAt - now > 45 * 60000) return false;

    // 【v7】能记到时间就说明「有袋且时间已校」——hasBag/needTime 一并落定
    room.hasBag = true;
    room.bagSeenAt = now;
    room.needTime = false;
    room.visitPurpose = "";
    room.timeGapTriedAt = 0;
    room.timeGapFailAt = 0;
    room.timeGapFailCnt = 0;

    let sameBag = (room.endAt > 0 && room.endAt > now - 20000 &&
        Math.abs(endAt - room.endAt) <= 90000);

    // 同一袋 + 已经有弹窗权威时间 + 这次是胶囊 → 只刷新「刚看到」，时间不动
    if (sameBag && room.endAtSrc === "popup" && src === "pill") {
        room.lastSeenAt = now;
        room.bagState = "SEEN";
        return false;
    }

    if (sameBag) {
        let old = room.endAt;
        room.endAt = endAt;
        // 弹窗可以覆盖弹窗/胶囊；胶囊不能覆盖弹窗（上面已 return）
        if (src === "popup" || room.endAtSrc !== "popup") room.endAtSrc = src;
        room.lastSeenAt = now;
        room.bagState = "SEEN";
        let diff = Math.round((endAt - old) / 1000);
        if (Math.abs(diff) >= 3) {
            log("[" + room.name + "] 校时 " + (diff > 0 ? "+" : "") + diff + " 秒（来源:" +
                (src === "popup" ? "弹窗" : "胶囊") + "）");
        }
        return false;
    }

    // 新袋
    room.endAt = endAt;
    room.endAtSrc = src;
    room.bagKey = room.key + "#" + Math.round(endAt / 1000);
    room.joinTargetSec = 0;
    room.isJoined = false;
    room.joinedAt = 0;
    room.joinProof = "";
    room.joinWeak = false;
    room.verifiedBagKey = "";
    room.verifyFailAt = 0;
    room.prizeOK = null;
    room.prizeText = "";
    room.needFanClub = false;
    room.joinFailedAt = 0;
    room.flowCount = 0;
    room.bagState = "SEEN";
    room.lastSeenAt = now;
    // 【v23】新袋 = 新开始：把「时间异常」计数归零，
    //   否则一间房上午抖了 3 次，下午每次异常都会直接跳到 6~10 分钟冷却。
    room.timeBugCnt = 0;
    room.timeBugUntil = 0;
    joinWindowOf(room);
    return true;
}

function resetRoomBag(room) {
    room.bagKey = "";
    room.endAt = 0;
    room.endAtSrc = "";
    room.joinTargetSec = 0;
    room.prizeOK = null;
    room.prizeText = "";
    room.needFanClub = false;
    room.isJoined = false;
    room.joinedAt = 0;
    room.joinProof = "";
    room.joinWeak = false;
    room.verifiedBagKey = "";
    room.verifyFailAt = 0;
    room.flowCount = 0;
    room.bagState = "UNKNOWN";
    room.hasBag = false;
    room.bagSeenAt = 0;
    room.needTime = false;
    room.visitPurpose = "";
    room.timeGapTriedAt = 0;
    // 【v8】不再清 timeGapFailAt：v7 在这里清零，等于把「专程去登记时间失败 →
    //   120 秒内别再专程来」的冷却当场作废。于是一间房刚开完奖、刚被 reset，
    //   下一轮就又能被 pickTimeGapRoom / pickRescanRoom 挑中，是来回滑的燃料之一。
    //   新袋真出现时 syncBag 会自己清它（见 syncBag 开头），保留冷却不会把房间锁死。
    // 【v9】新一袋开始，强刷计数归零（否则一间房刷满 2 次之后，后面每一袋都不再强刷）
    room.refreshCnt = 0;
}

function currentRoomBagKey(room) {
    if (!room) return "";
    return room.bagKey || (room.key + "#" + Math.round((room.endAt || 0) / 1000));
}

function isRoomBagVerified(room) {
    if (!room || !room.isJoined || !(room.endAt > Date.now())) return false;
    let k = currentRoomBagKey(room);
    return !!(k && room.verifiedBagKey && room.verifiedBagKey === k &&
        room.joinProof === "strong" && room.endAtSrc === "popup");
}

function markRoomBagVerified(room) {
    if (!room) return;
    let k = currentRoomBagKey(room);
    if (k) room.verifiedBagKey = k;
    room.verifyFailAt = 0;
}

/**
 * 标记为「待回访新福袋」：这间房刚开过奖、新袋还没抓到，换房前先挂上这个状态。
 * 45 秒后调度器会优先回访它（不会立刻原地打转，也不会把它判成“没有福袋”）。
 */
function markNeedRevisit(room, why, coolMs) {
    if (!room) return;
    let was = room.bagState;
    let cool = coolMs || 45000;
    room.bagState = "REVISIT";
    room.lastCheckedAt = Date.now();
    room.noneUntil = Date.now() + cool;
    if (was !== "REVISIT") {
        log("[" + room.name + "] 标记「待回访新福袋」" + (why ? "：" + why : "") + "，" +
            Math.round(cool / 1000) + " 秒后可回访");
    }
}

/** 【v37/合】袋候选中带有节点/文字/福袋词，或通过原生找色+高密低橙速核(fastConfirmed)，才直接标「有袋」 */
function hasBagConfirmEvidence(bag) {
    if (!bag || !bag.src) return false;
    if (bag.fastConfirmed) return true;
    return bag.src !== "icon" && bag.src !== "iconHigh";
}

function snapshotBagState(room) {
    if (!room) return null;
    return {
        bagState: room.bagState,
        hasBag: room.hasBag,
        needTime: room.needTime,
        noneUntil: room.noneUntil,
        endAt: room.endAt,
        lastSeenAt: room.lastSeenAt
    };
}

function applyDetectedBagState(room, bag) {
    if (!room || !bag) return false;
    let now = Date.now();
    // 胶囊倒计时仅作发现线索写入 pillSec，绝不覆盖/写入调度开奖时间 endAt（以弹窗「后开奖」为准）
    if (bag.remainSec >= 1) {
        room.pillSec = bag.remainSec;
        room.pillAt = now;
    }
    let keepPopupTime = (room.endAt > now + 5000 && room.endAtSrc === "popup");
    if (!hasBagConfirmEvidence(bag) && !keepPopupTime) {
        return false;
    }
    let wasSeen = room.hasBag && room.bagState === "SEEN";
    room.hasBag = true;
    room.bagSeenAt = now;
    if (!keepPopupTime) room.needTime = true;
    if (room.bagState !== "SEEN") {
        room.bagState = "SEEN";
        room.lastSeenAt = now;
    }
    return !wasSeen;
}

function restoreUnconfirmedBagState(room, snap) {
    if (!room || !snap) return;
    if (room.endAt > Date.now() + 5000 && room.endAtSrc === "popup") return;
    if (room.isJoined) return;
    room.bagState = snap.bagState || "UNKNOWN";
    room.hasBag = !!snap.hasBag;
    room.needTime = !!snap.needTime;
    room.noneUntil = snap.noneUntil || 0;
    room.lastSeenAt = snap.lastSeenAt || 0;
}

function judgeRoomPrize(room, bag, opts) {
    let hasTime = room.endAt > Date.now() + 5000;

    // 【v11】手动「验」用 forceVerify 跳过下面两道「不用再开窗」的短路：
    //   人点按钮就是要看弹窗里的权威时间，不能因为「已报名/已有时间」被省掉。
    if (!room.forceVerify) {
        // 已确认非目标 → 不用再开弹窗
        if (room.prizeOK === false) return false;
        // 已经是目标且时间也有 → 不用重复开
        if (room.prizeOK === true && hasTime) return true;
    }
    // 已经是目标但缺时间（左上角只显示“待参与/已参与”）→ 开弹窗补时间（限频见下）
    if (room.prizeOK === true && !hasTime) {
        let nowT = Date.now();
        // 【v10】needTime 的房（袋在、倒计时读不出来）窗口只有 18 秒，20 秒门槛等于
        //   一趟只试一次。放宽到 8 秒：一个窗口能试 2~3 次，又不至于疯狂开窗。
        let gate = room.needTime ? 8000 : 20000;
        if (nowT - (room.lastTimeTryAt || 0) < gate) return true;
        room.lastTimeTryAt = nowT;
    }

    if (room.prizeOK === null && !storage.get("onlyTargetPrize", true)) {
        room.prizeOK = true;
        room.prizeText = "未开启过滤";
        // 【v34】没开奖品过滤时若已有权威时间直接返回；缺时间或 forceVerify 则顺便把窗打开读时间
        if (hasTime && !room.forceVerify) return true;
    }

    let opened = ensurePopupOpen(room, bag, opts && opts.openOpts);
    if (opened !== "OK") {
        if (room.prizeOK === true) {
            if (!room.lastPopFailLogAt || Date.now() - room.lastPopFailLogAt > 30000) {
                room.lastPopFailLogAt = Date.now();
                log("[" + room.name + "] 想补开奖时间，但福袋弹窗打不开（" + opened + "）");
            }
            return true;
        }
        let asTarget = storage.get("unknownAsTarget", true);
        room.prizeOK = asTarget ? true : false;
        room.prizeText = "";
        log("[" + room.name + "] 弹窗打不开(" + opened + ") → " + (asTarget ? "按目标处理" : "按非目标跳过"));
        return room.prizeOK;
    }

    // 【v7】弹窗既然打开了，就先认定「这间房有袋」；时间读不到也不会退回「未知」
    room.hasBag = true;
    room.bagSeenAt = Date.now();
    if (room.bagState !== "SEEN") { room.bagState = "SEEN"; room.lastSeenAt = Date.now(); }

    let d = consumeOpenedPopupDetail(room, bag ? bag.remainSec : 0);
    // 【v34】首帧疑似「开奖结束」先等 650ms 二次读时确认，防换袋过渡帧误判 60s 时间异常（图1）
    if (isDrawEndedPopup(d) && !(room.endAt > Date.now() + 3000)) {
        let reP = recheckDrawEndedPopup(room, bag, d);
        d = reP.d;
        if (reP.ended) {
            markTimeBug(room, "补时间时发现弹窗已「开奖结束」");
            closePopup();
            return false;
        }
    }
    // 【v6】弹窗里还有「未达成 / 一键发表评论」→ 明确没报上，不能因为
    //       「235人已参与」这行统计文案就记成已报名（v5 就是这么误判的）
    if (hasRedJoinButton(d)) {
        room.isJoined = false;
    } else if (d.joinedStrong) {
        room.isJoined = true;
        room.joinedAt = room.joinedAt || Date.now();
        room.joinWeak = false;
        room.joinProof = "strong";
        countJoinOnce(room, "弹窗显示任务已完成");
        if (room.forceVerify || !hasTime) {
            let tt0 = readPopupTimeRetry(room, bag, d);
            if (tt0.sec > 0) {
                let prev0 = room.endAt || 0;
                applyPopupTime(room, tt0.sec);
                let diff0 = prev0 > 0 ? Math.round((room.endAt - prev0) / 1000) : 0;
                log("[" + room.name + "] 手动校时" +
                    (Math.abs(diff0) >= 1 ? "修正 " + diff0 + " 秒" : "确认时间") + "（以弹窗为准）");
            } else {
                room.needTime = true;
                log("[" + room.name + "] 手动校时：弹窗里没读到倒计时");
            }
        }
        if (room.endAtSrc === "popup") markRoomBagVerified(room);
        closePopup();
        room.prizeOK = true;
        if (!room.prizeText || room.prizeText === "未知") room.prizeText = "已报名";
        return true;
    }
    // 【v7】倒计时行可能晚 1~2 秒渲染 → 重读 + 窄带微距 OCR
    let tt = readPopupTimeRetry(room, bag, d);
    d = tt.d;
    if (tt.sec > 0) {
        let e2 = Date.now() + tt.sec * 1000;
        if (room.endAt <= 0) {
            room.endAt = e2;
            room.endAtSrc = "popup";
            if (!room.bagKey) room.bagKey = room.key + "#" + Math.round(room.endAt / 1000);
            log("[" + room.name + "] 从弹窗读到开奖时间 " + fmtSec(tt.sec));
        } else {
            // 弹窗上的“后开奖”最准 → 直接以它为准，并标记为权威时间
            let diff = Math.round((e2 - room.endAt) / 1000);
            if (Math.abs(diff) >= 3) log("[" + room.name + "] 以弹窗时间为准校正 " + diff + " 秒");
            room.endAt = e2;
            room.endAtSrc = "popup";
        }
        room.needTime = false;
        room.timeGapTriedAt = 0;
        room.timeGapFailAt = 0;
        room.timeGapFailCnt = 0;
    } else if (!hasTime) {
        room.needTime = true;
        log("[" + room.name + "] 弹窗里也没读到开奖时间，标记「有袋·时间未知」，稍后补");
        markTimeGapFail(room, "弹窗里没读到时间");
        closePopup();
        return room.prizeOK === true ? true : false;
    }

    let fcMode = storage.get("fanClubMode", "off");
    // 奖品已经判过，这次只是来补时间的 → 若发现未报上且可直接报名，保留原弹窗交给 joinFlow
    let inJoinWinNow = storage.get("immediateJoin", false) ||
        (room.endAt > Date.now() && ((room.endAt - Date.now()) / 1000) <= (joinWindowOf(room) + 3));
    if (room.prizeOK === true) {
        if (opts && opts.keepOpenForJoin && !room.isJoined && inJoinWinNow &&
            !joinBlocked(room, Date.now()) && !(d.fanClubBtn && !d.hasCommentBtn && fcMode !== "auto") &&
            (hasRedJoinButton(d) || !d.joinedStrong)) {
            opts.keptDetail = d;
            return true;
        }
        closePopup();
        return true;
    }

    if (d.fanClubBtn && !d.hasCommentBtn && fcMode !== "auto") {
        room.needFanClub = true;
        room.prizeOK = false;
        room.prizeText = "需粉丝团";
        log("[" + room.name + "] 只能靠加入粉丝团完成 → 跳过（模式=" + fcMode + "）");
        closePopup();
        return false;
    }

    let src = d.prizeText;
    if (!src || src.length < 1) src = d.full;
    let j = judgePrize(src);
    room.prizeOK = j.target;
    room.prizeText = (d.prizeText || "").slice(0, 24);
    log("[" + room.name + "] 奖品判定 " + (j.target ? "✅ 目标" : "❌ 非目标") + " | " + j.reason + " | " + room.prizeText);
    if (room.prizeOK && opts && opts.keepOpenForJoin && !room.isJoined &&
        (storage.get("immediateJoin", false) || (room.endAt > Date.now() && ((room.endAt - Date.now()) / 1000) <= (joinWindowOf(room) + 3))) &&
        !joinBlocked(room, Date.now()) && (hasRedJoinButton(d) || !d.joinedStrong)) {
        opts.keptDetail = d;
        return true;
    }
    closePopup();
    return room.prizeOK;
}

function travelCostSec(target) {
    let ti = indexInOrder(target.name);
    let steps = 2;
    if (ti !== -1 && curPos !== -1) steps = travelStepCount(curPos, ti);
    let per = 1.35;             // 【合】快滑 + 节点标题缓存实测单格耗时
    let settle = (target && target.bagState === "SEEN" && target.endAtSrc === "popup") ? 6.5 : 10.5;
    return steps * per + settle;
}

/**
 * 【v5】「赶开奖」专用路程估算：只算滑过去 + 读一次店名，不算落地等袋的 12.5 秒。
 * 只是到场看开奖，落地 1 秒就够；用 travelCostSec 会把很多本来赶得上的场次误判成「赶不上」。
 */
function rushCostSec(target) {
    let ti = indexInOrder(target.name);
    let steps = 2;
    if (ti !== -1 && curPos !== -1) steps = travelStepCount(curPos, ti);
    return steps * 1.1 + 4;
}

// 还有没有「确认是目标、但还没报名」的房（不含当前房）
function hasUnjoinedTarget(now, exceptCur) {
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (r.isJoined) continue;
        if (r.prizeOK !== true) continue;
        if (joinBlocked(r, now)) continue;
        if (r.navFailUntil && now < r.navFailUntil) continue;
        if (!r.endAt || r.endAt <= now + 8000) continue;
        if ((r.endAt - now) / 1000 > 2700) continue;
        if (exceptCur && sameShop(r.name, exceptCur.name)) continue;
        return r;
    }
    return null;
}

// 「留守房」= 已报名的房里最早开奖的那间；一个都没报上，就取已知目标里最早的
function earliestStayRoom(now, skipRoom) {
    let best = null;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (now < (r.timeBugUntil || 0)) continue;
        if (!r.endAt || r.endAt <= now) continue;
        if (!r.isJoined) continue;
        if (skipRoom && sameShop(r.name, skipRoom.name)) continue;
        if (r.navFailUntil && now < r.navFailUntil) continue;
        if (!best || r.endAt < best.endAt) best = r;
    }
    if (best) return best;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (now < (r.timeBugUntil || 0)) continue;
        if (!r.endAt || r.endAt <= now) continue;
        if (r.prizeOK !== true) continue;
        if (skipRoom && sameShop(r.name, skipRoom.name)) continue;
        if (r.navFailUntil && now < r.navFailUntil) continue;
        if (!best || r.endAt < best.endAt) best = r;
    }
    return best;
}

// 除当前房以外，离当前最近开奖的另一间活跃目标房
function earliestOtherActiveTarget(exceptRoom) {
    let now = Date.now();
    let best = null;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (exceptRoom && sameShop(r.name, exceptRoom.name)) continue;
        if (r.prizeOK === false) continue;
        if (!r.endAt || r.endAt <= now + 5000) continue;
        if (!best || r.endAt < best.endAt) best = r;
    }
    return best;
}

/**
 * 【v7】报名失败 3 次不再「永久放弃这一袋」。
 * 旧版 flowCount>=3 在 4 处调度判断里把这间房彻底锁死：网络慢/按钮没命中导致 3 次校验
 * 不过之后，哪怕这袋还剩 9 分钟也不会再试一次，悬浮窗就一直挂着「未知」。
 * 现在改成「失败后冷却 120 秒」，冷却一过自动清零、重新给 3 次机会。
 */
function joinBlocked(r, now) {
    if (!r) return false;
    now = now || Date.now();
    // 【v34】本袋只靠粉丝团（策略=跳过）时，直到本袋结束前不再反复空跑；袋子到期后自动复位
    if (r.needFanClub && storage.get("fanClubMode", "off") !== "auto") {
        if (r.endAt > now + 3000) return true;
        if (r.endAt > 0 && now > r.endAt + 3000) r.needFanClub = false;
    }
    if ((r.flowCount || 0) < 3) return false;
    if (now - (r.joinFailedAt || 0) < 120000) return true;
    r.flowCount = 0;
    r.joinFailedAt = 0;
    return false;
}

/**
 * 【v4】找「还没登记到开奖时间」的目标房（当前房除外）。
 * 用户的策略：没到开奖前，首要任务是把每个直播间的开袋时间记下来。
 * 所以这里不按「有没有报过名」筛，而按「有没有 endAt」筛：
 *   - 已有未来时间（>8 秒）→ 不需要登记；
 *   - 判过非目标（prizeOK===false）→ 不值得为它跑一趟；
 *   - 刚确认没袋/刚开奖（noneUntil 未到）→ 别马上回去；
 *   - 20 秒内刚看过 → 让一让，避免原地打转。
 * 评分：没去过的优先，其次最久没看的，再按距离扣分（近的优先）。
 */
/**
 * 【v16】「读不到时间」的冷却：从死写 120 秒改成可调 + 分情况。
 *
 * 为什么要改：120 秒当初是为了治「2↔3 号房来回滑」，但代价太硬。
 * 实机（2026-11-24 14:12~14:16）：
 *   14:12:43  1 号房确认有袋、倒计时没读出来 → 冷却到 14:14:43
 *   14:13:53  明明有空，pickTimeGapRoom 却因为「这间在冷却里」跳过了它，
 *             调度器跑去了开奖更晚的 3 号房
 *   14:16:13  人手动按「验」才读到 00:16
 *   14:16:29  1 号房开奖
 * 也就是说：120 秒的冷却直接把「漏一次开奖」换成了「少滑两趟」，不划算。
 *
 * 现在：
 *   · 基准 = timeGapRetrySec（默认 50 秒），比一趟「去 + 等袋 + 回」略长，不会原地打转；
 *   · 有袋但读不到倒计时（needTime / hasBag）→ 最多也就 50 秒就再试一次。
 *     这种房随时可能开奖，冷却久了就是拿漏开奖换省事；
 *   · 连着 3 趟连袋都没看到 → 240 秒。这种房是真的没袋，反复去纯烧路程。
 */
function timeGapCoolSec(room) {
    let base = cfgNum("timeGapRetrySec", 50, 20, 300);
    let n = (room && room.timeGapFailCnt) || 0;
    let baggy = !!(room && (room.needTime || room.hasBag || room.bagState === "SEEN"));
    if (n >= 3 && !baggy) return Math.max(base, 240);
    return base;
}

function timeGapBlocked(room, now) {
    if (!room || !room.timeGapFailAt) return false;
    return now - room.timeGapFailAt < timeGapCoolSec(room) * 1000;
}

/**
 * 记一次「没读到时间」。连续失败计数用于把「真的没袋」的房拉长冷却，
 * 同时保证日志里能一眼看出这间是第几次失败、要等多久。
 */
function markTimeGapFail(room, tag) {
    if (!room) return 0;
    let now = Date.now();
    // 距上次失败超过 10 分钟 → 中间换过袋了，连续计数重来
    if (!room.timeGapFailAt || now - room.timeGapFailAt > 600000) room.timeGapFailCnt = 0;
    room.timeGapFailCnt = (room.timeGapFailCnt || 0) + 1;
    room.timeGapFailAt = now;
    let cool = timeGapCoolSec(room);
    log("[" + room.name + "] " + (tag || "读不到时间") + " → 冷却 " + cool + " 秒" +
        (room.timeGapFailCnt > 1 ? "（连续第 " + room.timeGapFailCnt + " 次）" : ""));
    return cool;
}

/**
 * 【v16 C】就地重读：专程来登记时间的这趟走完窗口还是没读到 → 关窗重开一次再读。
 *
 * 实机的失败率约 1/7（今天「时间已确认」42 次、「仍没读到」7 次），
 * 而同一间房隔一分钟又能读到 —— 说明不是识别格式问题，而是弹窗卡在旧帧、
 * 或者「XX:XX 后开奖」那一行晚渲染。旧版遇到这种只能认输、冷却 120 秒再跑一整趟；
 * 现在先在本房把弹窗关掉重开（约 3~4 秒），能救回一半，省掉一次来回。
 *
 * 只做「读时间」，不碰报名状态/奖品判定 —— 那些是 joinFlow 的职责，
 * 在这里顺带做会把「已报名」和「未报名」两套流程搅在一起（v8 的跨房串读就是这么来的）。
 */
function retryReadTimeOnSite(room) {
    if (!room) return false;
    if (!stillInRoom(room, "就地重读")) return false;
    log("[" + room.name + "] 窗口走完还没读到时间 → 关窗重开一次再读");
    try { closePopup(); } catch (e) { }
    pauseSleep(random(320, 460));
    if (!stillInRoom(room, "就地重读-开窗前")) return false;
    let b = findBagIcon(0);
    if (!b) b = findFudai(false, 0);
    if (!b) {
        log("[" + room.name + "] 就地重读：没扫到袋身，放弃");
        return false;
    }
    let op = ensurePopupOpen(room, b);
    if (op !== "OK") {
        log("[" + room.name + "] 就地重读：弹窗没开出来（" + op + "）");
        try { closePopup(); } catch (e2) { }
        return false;
    }
    let d = consumeOpenedPopupDetail(room, 0);
    let tt = readPopupTimeRetry(room, b, d);
    if (tt.sec > 0) {
        let e2 = Date.now() + tt.sec * 1000;
        let diff = room.endAt > 0 ? Math.round((e2 - room.endAt) / 1000) : 0;
        room.endAt = e2;
        room.endAtSrc = "popup";
        if (!room.bagKey) room.bagKey = room.key + "#" + Math.round(room.endAt / 1000);
        room.needTime = false;
        room.visitPurpose = "";
        room.timeGapTriedAt = 0;
        room.timeGapFailAt = 0;
        room.timeGapFailCnt = 0;
        log("[" + room.name + "] 就地重读成功：" + fmtSec(tt.sec) + " 后开奖" +
            (Math.abs(diff) >= 3 ? "（比原来的估计" + (diff > 0 ? "+" : "") + diff + " 秒）" : ""));
        try { closePopup(); } catch (e3) { }
        return true;
    }
    log("[" + room.name + "] 就地重读也没读到（这间弹窗可能真的不显示倒计时）");
    try { closePopup(); } catch (e4) { }
    return false;
}

function pickTimeGapRoom(cur) {
    let now = Date.now();
    let best = null, bestScore = -1e9;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r || !isActiveTarget(r)) continue;
        // 【v23】时间异常（弹窗「开奖结束」但胶囊还有袋）的房：到访也读不出时间，先不去
        if (now < (r.timeBugUntil || 0)) continue;
        if (cur && sameShop(r.name, cur.name)) continue;
        if (r.endAt > now + 8000) continue;
        if (r.prizeOK === false) continue;
        if (joinBlocked(r, now)) continue;
        if (r.noneUntil > now) continue;
        // 【v7】专门去登记过、但没读到的房要冷却，避免 2↔3 号房来回滑。
        //   【v16】时长改由 timeGapCoolSec 决定（默认 50 秒；有袋的最多 50 秒就再试）
        if (timeGapBlocked(r, now)) continue;
        // 【v8】上一趟前往失败的房，30 秒内不再派（否则每轮都重复「滑过去→没到→回来」）
        if (r.navFailUntil && now < r.navFailUntil) continue;
        if (now - (r.lastCheckedAt || 0) < 20000) continue;
        let score = (r.visitCount || 0) === 0 ? 1000 : 0;
        if (r.needTime) score += 400;      // 「有袋但没时间」优先补
        score += Math.min(600, (now - (r.lastCheckedAt || 0)) / 1000);
        let ti = indexInOrder(r.name);
        if (ti !== -1 && curPos !== -1) score -= Math.abs(ti - curPos) * 8;
        if (score > bestScore) { bestScore = score; best = r; }
    }
    return best;
}

let lastGapLogAt = 0;

function chooseNext(cur) {
    let now = Date.now();
    let rushSec = cfgNum("rushDrawSec", 75, 20, 120);
    let joinMax = cfgNum("joinMaxSec", 50, 12, 120);
    let stayNearSec = Math.max(joinMax + 15, 70);
    let rescanMarginSec = Math.max(rushSec + 20, 95);
    let curIsTarget = !!(cur && isActiveTarget(cur));

    // ⓪ 已报名且还没开奖 → 关掉「报名后离开」时绝不离开半步
    if (curIsTarget && cur.isJoined && cur.endAt > now - 15000 && !storage.get("leaveAfterJoin", false)) {
        return { action: "STAY", room: cur, rem: cur.endAt > now ? (cur.endAt - now) / 1000 : 0, cost: 0, why: "已报死守" };
    }

    // ① 最高优先级：另一间目标房临近窗口 / 即将开奖（<= rushDrawSec）且严格早于当前房 → 立刻赶过去
    let ug = urgentDrawRoom(cur, rushSec);
    if (ug) {
        return { action: "GO", room: ug.room, rem: ug.rem, cost: ug.cost, why: "赶开奖" };
    }

    // ①d 正在执行“专程登记时间”且未到超时 → 先留住把时间读完
    if (curIsTarget && cur.visitPurpose === "timegap" &&
        now - (cur.timeGapTriedAt || 0) < cfgNum("timeGapWaitSec", 18, 12, 40) * 1000) {
        return { action: "STAY", room: cur, rem: 0, cost: 0, why: "登记时间中" };
    }

    // ①b 当前房已进/接近报名窗口（<= stayNearSec），且没别的房比它更早 → 留在本房等点报名
    if (curIsTarget && !cur.isJoined && cur.prizeOK !== false && cur.endAt > now &&
        (cur.endAt - now) <= stayNearSec * 1000 && !joinBlocked(cur, now)) {
        return { action: "STAY", room: cur, rem: (cur.endAt - now) / 1000, cost: 0, why: "等窗口" };
    }

    // ①c 手动值守 / 刚进新房落地保护
    if (cur && (manualHoldUntil > now || patrolHoldUntil > now)) {
        let remH = (curIsTarget && cur.endAt > now) ? (cur.endAt - now) / 1000 : 0;
        return {
            action: "STAY", room: cur, rem: remH, cost: 0,
            why: patrolHoldUntil > now ? "巡查中" : "手动值守"
        };
    }

    // 若开了「进房即报名」，保持进房即报；但本版默认关闭，不拦在长房
    let waitingNewBag = !!(cur && cur.bagState === "REVISIT" && now < (cur.noneUntil || 0));
    if (storage.get("immediateJoin", false) && curIsTarget && !waitingNewBag && !cur.isJoined &&
        cur.prizeOK !== false && !joinBlocked(cur, now) && now >= (cur.nextJoinTryAt || 0)) {
        if (cur.endAt <= 0 || cur.endAt > now + 4000) {
            return { action: "STAY", room: cur, cost: 0, rem: cur.endAt > now ? (cur.endAt - now) / 1000 : 0, why: "进房即报" };
        }
    }

    let cooling = (cur && !cur.isJoined && now < (cur.nextJoinTryAt || 0)) ? cur : null;

    // ② 【1分钟版核心修复 1】还有目标房是「未知 / 待回访 / 有袋缺时间」→ 当前房余量充裕时主动去扫时间！
    if (storage.get("rescanUnknown", true)) {
        let e0 = earliestStayRoom(now, cooling);
        let budget = (e0 && e0.endAt > now) ? (e0.endAt - now) / 1000 : 99999;
        let curRem = (curIsTarget && cur.endAt > now) ? (cur.endAt - now) / 1000 : 99999;
        if (curRem > rescanMarginSec) {
            let gap = pickTimeGapRoom(cur);
            if (gap) {
                let cost = travelCostSec(gap);
                let gapWait = cfgNum("timeGapWaitSec", 18, 12, 40);
                let roundNeed = cost * 2 + gapWait + 16;
                if (budget - roundNeed >= 0 && budget - cost * 2 >= rushSec) {
                    return { action: "GO", room: gap, rem: 0, cost: cost, why: "登记时间", budget: budget };
                }
            }
        }
    }

    // ③ 【1分钟版核心修复 2】所有已知目标房比时间：永远切去「剩余时间更短」的那间蹲守！
    let cands = [];
    let curInCands = null;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (now < (r.timeBugUntil || 0)) continue;
        if (r.isJoined) continue;
        if (r.prizeOK !== true) continue;
        if (joinBlocked(r, now)) continue;
        if (now < (r.nextJoinTryAt || 0)) continue;
        if (r.navFailUntil && now < r.navFailUntil) continue;
        if (cooling && sameShop(r.name, cooling.name)) continue;
        if (!r.endAt || r.endAt <= now + 8000) continue;
        let rem = (r.endAt - now) / 1000;
        if (rem > 2700) continue;
        let cost = travelCostSec(r);
        let isCur = cur && sameShop(r.name, cur.name);
        if (!isCur && rem - cost < 12) continue;
        let item = { room: r, rem: rem, cost: cost, isCur: isCur };
        cands.push(item);
        if (isCur) curInCands = item;
    }
    if (cands.length > 0) {
        cands.sort(function (a, b) { return a.rem - b.rem; });
        let b = cands[0];
        if (b.isCur) {
            return { action: "STAY", room: b.room, rem: b.rem, cost: 0, why: "等窗口" };
        }
        // 防抖：若当前房本身也是有效未报名房，别房至少比本房早 >=12 秒才切过去
        if (curInCands && (curInCands.rem - b.rem) < 12) {
            return { action: "STAY", room: curInCands.room, rem: curInCands.rem, cost: 0, why: "等窗口" };
        }
        return { action: "GO", room: b.room, rem: b.rem, cost: b.cost, why: "去更短房" };
    }

    // ④ 兜底留守房（已报名或仅剩的目标房）
    let e = earliestStayRoom(now, cooling);
    if (e) {
        let isCur = cur && sameShop(e.name, cur.name);
        let cost = isCur ? 0 : travelCostSec(e);
        let remE = (e.endAt - now) / 1000;
        if (!isCur && remE - cost < 3 && curIsTarget && cur.isJoined && cur.endAt > now) {
            return { action: "STAY", room: cur, rem: (cur.endAt - now) / 1000, cost: 0, why: "留本房" };
        }
        return {
            action: isCur ? "STAY" : "GO", room: e,
            rem: remE, cost: cost, why: isCur ? "等开奖" : "去等开奖"
        };
    }

    // ⑤ 都没有目标袋 → 补扫其它待查/无袋目标房
    if (storage.get("rescanUnknown", true)) {
        let u = pickRescanRoom(cur);
        if (u) return { action: "RESCAN", room: u, rem: 0, cost: 0 };
    }
    return { action: "IDLE", room: null, rem: 0, cost: 0 };
}

function hasImminentDraw(exceptRoom, sec) {
    let now = Date.now();
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (exceptRoom && r.key === exceptRoom.key) continue;
        if (r.prizeOK === false) continue;
        if (r.endAt <= now) continue;
        if ((r.endAt - now) / 1000 <= sec) return r;
    }
    return null;
}

function urgentDrawRoom(cur, maxSec) {
    let now = Date.now();
    let limit = maxSec;
    if (cur && isActiveTarget(cur) && cur.endAt > now && cur.prizeOK !== false) {
        let cr = (cur.endAt - now) / 1000;
        if (cr <= limit) return null;
        limit = Math.min(limit, cr - 0.5);
    }
    let best = null, bestRem = 0, bestCost = 0;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (cur && r.key === cur.key) continue;
        if (r.prizeOK === false) continue;
        if (!r.isJoined && r.prizeOK !== true) continue;
        if (r.navFailUntil && now < r.navFailUntil) continue;
        if (!r.endAt || r.endAt <= now) continue;
        let rem = (r.endAt - now) / 1000;
        if (rem > limit) continue;
        let cost = r.isJoined ? rushCostSec(r) : travelCostSec(r);
        if (rem - cost < (r.isJoined ? 2 : 3)) continue;
        if (!best || r.endAt < best.endAt) { best = r; bestRem = rem; bestCost = cost; }
    }
    if (!best) return null;
    return { room: best, rem: bestRem, cost: bestCost };
}

function stayOrLeave(room) {
    let now = Date.now();
    let rem = room.endAt > 0 ? (room.endAt - now) / 1000 : 0;
    if (rem <= -15) return false;
    if (!isActiveTarget(room)) return false;

    let guard = cfgNum("stayGuardSec", 70, 30, 900);
    let rushSec = cfgNum("rushDrawSec", 75, 20, 120);
    let exploreMargin = Math.max(rushSec + 20, 95);
    let e = earliestStayRoom(now);
    let isEar = e && sameShop(e.name, room.name);
    let leaveOK = storage.get("leaveAfterJoin", false);
    let hasCupPink = (room.endAt > 0 && rem <= 25 && rem > -15)
        ? !!findPinkButton()
        : (!!findKnowNode() || (!!findPinkButton() && popupStillOpen(true)));
    let nearDrawNow = (room.endAt > 0 && rem <= 6 && rem > -15) || hasCupPink;

    let stayNow = false;
    if (nearDrawNow) stayNow = true;
    else if (!leaveOK && room.isJoined) stayNow = true; // 关掉「报名后离开」→ 报完绝不离开，直接原地锁到开奖
    else if (rem <= guard && isEar) stayNow = true;
    else if (leaveOK && rem > exploreMargin && hasUnjoinedTarget(now, room)) stayNow = false;
    else if (isEar) stayNow = false;

    if (!stayNow) return false;
    let lr = lockUntilDraw(room);
    if (lr === "CLOSED") log("[" + room.name + "] 锁房中主播下播，跳过本次开奖处理");
    if (lr === "DREW") postDrawRefresh(room);
    return true;
}

function pickStalestRoom(cur, remSec) {
    let now = Date.now();
    let best = null, bestStale = 0;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r || !cur || !isActiveTarget(r)) continue;
        if (now < (r.timeBugUntil || 0)) continue;
        if (r.key === cur.key) continue;
        if (r.isJoined) continue;
        if (r.endAt > now && r.prizeOK === true) continue;
        if (r.bagState === "NONE" && r.noneUntil > now) continue;
        if (timeGapBlocked(r, now)) continue;
        if (r.navFailUntil && now < r.navFailUntil) continue;
        if (joinBlocked(r, now)) continue;
        let cost = travelCostSec(r) * 2 + 20;
        if (remSec < cost + 60) continue;
        let stale = now - (r.lastCheckedAt || 0);
        if (stale < 45000) continue;
        if (stale > bestStale) { bestStale = stale; best = r; }
    }
    return best;
}

function pickRescanRoom(cur) {
    let now = Date.now();
    let best = null, bestScore = -1e9;
    for (let i = 0; i < order.length; i++) {
        let r = findRoomByName(order[i]);
        if (!r || !isActiveTarget(r)) continue;
        if (now < (r.timeBugUntil || 0)) continue;
        if (cur && sameShop(r.name, cur.name)) continue;
        if (r.endAt > now && r.prizeOK === true) continue;
        if (r.isJoined && r.endAt > now) continue;
        if (timeGapBlocked(r, now)) continue;
        if (r.navFailUntil && now < r.navFailUntil) continue;
        if (r.bagState === "NONE" && r.noneUntil > now) continue;
        if (r.bagState === "REVISIT" && r.noneUntil > now) continue;
        let unknown = (r.bagState === "UNKNOWN" || r.bagState === "REVISIT" || r.needTime);
        let stale = now - (r.lastCheckedAt || 0);
        if (!unknown && stale < 50000) continue;
        let dist = 1;
        let ti = indexInOrder(r.name);
        if (ti !== -1 && curPos !== -1) dist = travelStepCount(curPos, ti);
        let score = (unknown ? 1000 : 0) + (r.needTime ? 400 : 0) + stale / 1000 - dist * 20;
        if (score > bestScore) { bestScore = score; best = r; }
    }
    return best;
}

// 去掉 order 里“同一间房”的重复条目（同品牌前两位、户外状态相同即视为同一间）
function dedupeOrder() {
    if (order.length < 2) return;
    for (let i = order.length - 1; i >= 0; i--) {
        for (let j = 0; j < i; j++) {
            if (sameShop(order[i], order[j])) {
                log("合并重复房间记录: " + order[i] + " → " + order[j]);
                if (curPos === i) curPos = j;
                else if (curPos > i) curPos--;
                order.splice(i, 1);
                break;
            }
        }
    }
}

// ==================== 11. 页面与导航 ====================

/**
 * 【v28】「现在是不是关注列表」的便宜版：只查无障碍节点，约 20ms。
 *
 * 为什么不用 isLiveList()：它找不到节点时会走一次 OCR（~200ms），而浮窗每秒都要重画，
 *   1 秒一次 OCR 会把主线程拖慢。这里只认页头那个「正在直播」节点；查不到就当不在列表页，
 *   最坏情况只是浮窗位置晚 1 秒切回来（肉眼看不出来）。
 */
let lastListChkAt = 0;
function listPageQuick() {
    let now = Date.now();
    if (now - lastListChkAt < 700) return floatyOnList;
    lastListChkAt = now;
    if (hasLiveInputQuick() || readTitleNodeOnly()) {
        floatyOnList = false;
        _listTickerHits = 0;
        return false;
    }
    try {
        let sList = textContains("正在直播").boundsInside(0, 0, W, Math.floor(H * 0.16));
        if (typeof sList.visibleToUser === "function") sList = sList.visibleToUser(true);
        let n = sList.findOne(20);
        floatyOnList = !!(n && (typeof n.visibleToUser !== "function" || n.visibleToUser() !== false));
    } catch (e) { }
    return floatyOnList;
}

/**
 * 「我现在就在『正在直播』那个列表页」—— 所有位置判断的地基。
 *
 * 【v28】这个函数判错的代价不是「重试一次」，而是上层直接按返回键。
 *   实机这个列表是「< 正在直播 ⋯」的二级页：按一次回关注页，按第二次就是「推荐」流。
 *   旧版节点只等 50ms、OCR 只扫中间 44% 宽，列表刚渲染/刚滑完的那一下很容易判 false，
 *   于是 ensureLiveList / recoverToLiveList 连按两次返回 —— 用户看到的就是
 *   「脚本自己跑去刷推荐」。现在三级判据，从便宜到贵：
 *     ① 无障碍标题「正在直播」，等 150ms（页面刚出来时节点树需要时间）
 *     ② OCR 全宽带（0.03~0.97W，覆盖居中/左对齐两种版式），加「更多直播」
 *     ③ 结构兜底：≥2 个「卖货」标签且分处两列（只有这个 2 列卡片列表才有）
 */
function isLiveList() {
    try {
        let n = textContains("正在直播").boundsInside(0, 0, W, Math.floor(H * 0.20)).findOne(150);
        if (n) return true;
    } catch (e) { }
    try {
        let items = ocrRegion(Math.floor(W * 0.03), Math.floor(H * 0.025),
            Math.floor(W * 0.94), Math.floor(H * 0.075), 1.0);
        for (let i = 0; i < items.length; i++) {
            let t = String(items[i].text || "");
            if (t.indexOf("正在直播") !== -1 || t.indexOf("更多直播") !== -1) return true;
        }
    } catch (e) { }
    // ③ 标题栏被滑动/弹层遮住时，靠卡片结构认：2 列卡片各有一个「卖货」角标
    //   先数标签再问店名：直播间里通常只有一个，不必为它多跑一次 readTitle。
    try {
        let tags = textContains("卖货").boundsInside(0, Math.floor(H * 0.15),
            W, Math.floor(H * 0.98)).find();
        if (tags && tags.length >= 2) {
            if (readTitle()) return false;      // 读得到店名 = 在直播间，绝不认成列表
            let xs = [];
            for (let i = 0; i < tags.length; i++) {
                try { xs.push(tags[i].bounds().centerX()); } catch (e2) { }
            }
            for (let i = 0; i < xs.length; i++) {
                for (let j = i + 1; j < xs.length; j++) {
                    if (Math.abs(xs[i] - xs[j]) > W * 0.25) return true;
                }
            }
        }
    } catch (e) { }
    return false;
}

function _scoreTitleCandidates(cands, loose) {
    if (!cands || !cands.length) return "";
    let minCy = 1e9;
    for (let i = 0; i < cands.length; i++) {
        if (cands[i].cy < minCy) minCy = cands[i].cy;
    }
    let rowTol = Math.max(8, Math.floor(H * 0.013));
    let best = "", bestScore = -1e9;
    let tailRe = loose
        ? /(?:旗舰店直播间|旗舰店|专卖店|专营店|官方店|直营店|渔具店|钓具店|户外店|号店|直播间|官旗号|官方号|旗舰号|店|旗舰|官方|户外|渔具|钓具|直播)$/
        : /(?:旗舰店直播间|旗舰店|专卖店|专营店|官方店|直营店|渔具店|钓具店|户外店|号店|直播间|官旗号|官方号|旗舰号|工作室|俱乐部|店)$/;
    for (let i = 0; i < cands.length; i++) {
        let c = cands[i];
        let nm = c.nm;
        let sc = 0;
        if (c.cy <= minCy + rowTol && c.cy <= H * 0.084) sc += 4;
        else if (c.cy > minCy + Math.floor(H * 0.016)) sc -= 4;
        if (c.cxLeft >= W * 0.115 && c.cxLeft <= W * 0.28) sc += 1.2;
        if (loose && isPlausibleTitle(nm)) sc += 3;
        if (tailRe.test(nm)) sc += 3;
        if (nm.indexOf("旗舰") !== -1 || nm.indexOf("官方") !== -1 || nm.indexOf("户外") !== -1 || nm.indexOf("直播间") !== -1) sc += 2;
        sc += Math.min(nm.length, 12) / 12;
        if (sc > bestScore) { bestScore = sc; best = nm; }
    }
    return best;
}

function _readTitleNode(loose) {
    try {
        let nodes = className("android.widget.TextView").boundsInside(
            0, Math.floor(H * 0.015), Math.floor(W * 0.70), Math.floor(H * 0.105)).find();
        if (!nodes || !nodes.length) return "";
        let cands = [];
        for (let i = 0; i < nodes.length; i++) {
            let t = "";
            try {
                t = nodes[i].text() || "";
                if (!t && typeof nodes[i].desc === "function") {
                    let dc = nodes[i].desc() || "";
                    if (dc && !/(?:头像|按钮|图标|关闭|返回)$/.test(dc)) t = dc;
                }
            } catch (e) { continue; }
            if (!t) continue;
            let rawCompact = String(t).replace(/\s+/g, "");
            if (rawCompact.length > 36) continue;
            if (isNoiseTitle(rawCompact)) continue;
            let b = null;
            try { b = nodes[i].bounds(); } catch (e2) { b = null; }
            if (b) {
                if (b.bottom <= H * 0.042) continue;   // 跳过顶部状态栏时间/图标
                if (b.left >= W * 0.45) continue;      // 跳过右侧红心/关注按钮/在线人数
                if (b.right <= W * 0.130) continue;    // 跳过左侧头像角标文字
            }
            let nm = cleanName(rawCompact);
            if (!nm || nm.length < 2 || nm.length > 18 || /^\d+$/.test(nm)) continue;
            if (loose) {
                if (isJunkTitleLabel(nm) || isFeedWord(nm)) continue;
            } else if (!isPlausibleTitle(nm)) {
                continue;
            }
            cands.push({
                nm: nm,
                cy: b ? b.centerY() : Math.floor(H * 0.064),
                cxLeft: b ? b.left : Math.floor(W * 0.145)
            });
        }
        let best = _scoreTitleCandidates(cands, loose);
        if (best) return canonicalTitle(best, true);
    } catch (e) { }
    return "";
}

function _extractOcrTitleFromItems(items, loose) {
    if (!items || !items.length) return "";
    let valid = [];
    for (let i = 0; i < items.length; i++) {
        let txt = String(items[i].text || "").replace(/\s+/g, "");
        if (!txt || isNoiseTitle(txt)) continue;
        valid.push({ text: txt, x: items[i].x || 0, y: items[i].y || 0 });
    }
    if (!valid.length) return "";
    valid.sort(function (a, b) { return a.y - b.y; });
    let minY = valid[0].y;
    let rowTol = Math.max(10, Math.floor(H * 0.014));
    let row = [];
    for (let i = 0; i < valid.length; i++) {
        if (valid[i].y - minY <= rowTol) row.push(valid[i]);
    }
    row.sort(function (a, b) { return a.x - b.x; });
    let s = "";
    let hasNonDigit = false;
    for (let i = 0; i < row.length; i++) {
        if (!/^\d+$/.test(row[i].text)) { hasNonDigit = true; break; }
    }
    if (!hasNonDigit) return "";
    for (let i = 0; i < row.length; i++) {
        let tk = row[i].text;
        // 跳过短房名右侧红心粉丝牌数字（如 "1" / "12"），防止粘到房名末尾
        if (/^\d{1,3}$/.test(tk) && s.length >= 2 && (row[i].x > W * 0.36 || i === row.length - 1)) continue;
        s += tk;
    }
    let nm = cleanName(s);
    if (!nm || nm.length < 2 || /^\d+$/.test(nm)) return "";
    if (loose) {
        if (isJunkTitleLabel(nm) || isFeedWord(nm)) return "";
        return nm;
    }
    return isPlausibleTitle(nm) ? nm : "";
}

function _readTitleOcr(loose) {
    let f = getFrame(250);
    if (f && _frameAt > 0 && _titleCache.frameRef === f && _titleCache.frameAt === _frameAt) {
        if (loose && _titleCache.looseSet) return _titleCache.loose;
        if (!loose && _titleCache.strictSet) return _titleCache.strict;
    }
    let res = "";
    try {
        let L = Math.floor(W * C.titleL), T = Math.floor(H * C.titleT);
        let Wd = Math.floor(W * C.titleW), Hd = Math.floor(H * C.titleH);
        let nm = _extractOcrTitleFromItems(ocrRegion(L, T, Wd, Hd, 1.35), loose);
        if (!nm && typeof ocrRegionContrast === "function") {
            nm = _extractOcrTitleFromItems(ocrRegionContrast(L, T, Wd, Hd, 1.8, 190, "BINARY_INV"), loose);
        }
        if (nm) res = canonicalTitle(nm, false);
    } catch (e) { }
    if (f && _frameAt > 0) {
        if (_titleCache.frameRef !== f || _titleCache.frameAt !== _frameAt) {
            _titleCache = { frameAt: _frameAt, frameRef: f, strict: "", strictSet: false, loose: "", looseSet: false };
        }
        if (loose) { _titleCache.loose = res; _titleCache.looseSet = true; }
        else { _titleCache.strict = res; _titleCache.strictSet = true; }
    }
    return res;
}

function readTitleNodeOnly() {
    // 无障碍节点读店名（零 OCR，用于常规读名与 waitBagInRoom 轻量感知手动滑房）
    return _readTitleNode(false);
}

function readTitle() {
    // 1) 先用无障碍节点读店名：节点里的文字是精确的，不会把“领路人官方旗舰店”读成“领铃方店”
    let nodeNm = _readTitleNode(false);
    if (nodeNm) return nodeNm;

    // 2) 节点读不到再走同帧缓存 OCR
    return _readTitleOcr(false);
}

// ==================== 10.5 位置守卫（v8 新增） ====================

/**
 * 【v8】「我现在还在 room 这间房吗？」
 *
 * 为什么必须要有：v7 的阻塞函数（lockUntilDraw / postDrawRefresh / newBagProbe /
 * slideAwayAndBack）都默认「脚本自己滑到的房 = 传进来的 room」——读的是当前画面，
 * 写的却是参数里的房间，全程一次 readTitle 都不做。只要两者不一致
 * （人手动切房、快速转场落点偏了、滑动被弹窗吃掉），就会把 A 房的倒计时、
 * 「已参与」写成 B 房的，于是 B 房的时间被算错、开奖被错过，之后还被当成
 * 「刚开完奖」反复回访。
 *
 * 判据故意保守：读不到标题时返回 true（放行）。弹窗遮挡、页面重渲染都会读不到，
 * 那不代表位置错了；宁可放过一次，也不要误判成「离开」把正常流程打断。
 * 返回 false 时顺手把游标校正到真实房间，避免后面继续按错位的 order 算格数。
 */
function stillInRoom(room, tag) {
    if (!room) return true;
    let t = readTitle();
    if (!t) return true;
    if (sameShop(t, room.name)) return true;
    log("⚠ 位置校验失败（" + (tag || "锁房") + "）：画面是「" + shortName(t) +
        "」，本该在「" + shortName(room.name) + "」→ 中止本房状态写入");
    setCursor(t);
    return false;
}

// 把游标指到某个已知房间（不动 order 结构，只改 curPos/curName）
function setCursor(name) {
    if (!name) return;
    let i = indexInOrder(name);
    if (i !== -1) { curPos = i; curName = name; }
}

/** 【v41】记录「脚本主动落位」所在房间（传空串表示退回列表页，待进房重对齐）。 */
function noteScriptRoom(name) {
    expectedCurRoom = name || "";
}

/**
 * 【v41】无暂停手动滑房感知：当脚本未发起切房而实时店名变化时，
 * 立即对齐游标与浮窗「▶」，解除旧房无袋/读时冷却并给轻量驻留，确保立刻扫袋并验证。
 */
function handleManualRoomArrivalIfAny(here) {
    if (!here) return false;
    if (indexInOrder(here) !== -1) setCursor(here);
    else syncOrder(here, dir, false);
    if (!expectedCurRoom) {
        expectedCurRoom = here;
        return false;
    }
    if (sameShop(here, expectedCurRoom)) {
        expectedCurRoom = here;
        return false;
    }
    if (feedUiHit(false) || isLiveList()) return false;
    let prevName = expectedCurRoom;
    expectedCurRoom = here;
    let mr = findRoomByName(here);
    if (mr) {
        mr.lastCheckedAt = 0;
        if (mr.bagState === "NONE" || mr.bagState === "REVISIT") {
            mr.bagState = mr.hasBag ? "SEEN" : "UNKNOWN";
        }
        mr.noneUntil = 0;
        mr.navFailUntil = 0;
        mr.visitPurpose = "";
    }
    let holdSec = cfgNum("manualSwipeHoldSec", 15, 0, 60);
    if (holdSec > 0) {
        manualHoldUntil = Math.max(manualHoldUntil, Date.now() + holdSec * 1000);
    }
    act("manual", "手动切换 " + shortName(here), 1);
    log("👤 检测到手动滑到「" + shortName(here) + "」（原预期「" + shortName(prevName) +
        "」）→ 已对齐游标并立即扫描本房" + (holdSec > 0 ? "（" + holdSec + " 秒内不主动离开，赶开奖仍优先）" : ""));
    return true;
}

// 仅在 OCR 错字场景下把「同间房但个别字读错」的标题归并到已知房间名；
// 无障碍节点直读（fromNode=true）不做模糊前缀猜测，绝不把「沃鼎无界官方直播间」误合并成「沃鼎官方旗舰店」。
function canonicalTitle(nm, fromNode) {
    if (!nm) return "";
    let r = findRoomByName(nm);
    if (r) return r.name;
    if (fromNode) return nm;
    let outT = nm.indexOf("户外") !== -1;
    let offT = nm.indexOf("官方") !== -1;
    let sufT = _shopSuffixTag(nm);
    let numT = _shopRoomNums(nm);
    let coreT = coreKey(nm);
    if (coreT.length < 3) return nm;
    for (let i = 0; i < rooms.length; i++) {
        let k = rooms[i];
        if (!k || !k.name) continue;
        let outK = k.name.indexOf("户外") !== -1;
        if (outT !== outK) continue;
        let offK = k.name.indexOf("官方") !== -1;
        if (offT !== offK) {
            let brokenT = !offT && nm.indexOf("官") !== -1;
            let brokenK = !offK && k.name.indexOf("官") !== -1;
            if (!brokenT && !brokenK) continue;
        }
        let sufK = _shopSuffixTag(k.name);
        if (sufT && sufK && sufT !== sufK) continue;
        if ((sufT && !sufK && k.name.length < 5) || (sufK && !sufT && nm.length < 5)) continue;
        let numK = _shopRoomNums(k.name);
        if (numT && numK && numT !== numK) continue;
        let coreK = coreKey(k.name);
        if (coreK.length < 3) continue;
        if (Math.abs(nm.length - k.name.length) >= 3 && (sufT || sufK)) {
            if ((!sufT || !sufK) && Math.min(nm.length, k.name.length) >= 5 &&
                (nm.indexOf(k.name) === 0 || k.name.indexOf(nm) === 0)) {
                return k.name;
            }
            continue;
        }
        // 长度相差超过 1 且核心并非彼此前缀时，属于不同子店（如「沃鼎无界」vs「沃鼎官方」）
        if (Math.abs(coreT.length - coreK.length) > 1) {
            if ((!sufT || !sufK) && Math.min(coreT.length, coreK.length) >= 4 &&
                (coreT.indexOf(coreK) === 0 || coreK.indexOf(coreT) === 0)) {
                return k.name;
            }
            continue;
        }
        if (coreT.charAt(0) !== coreK.charAt(0)) continue;
        let minL = Math.min(coreT.length, coreK.length);
        let maxL = Math.max(coreT.length, coreK.length);
        let samePos = 0;
        for (let ci = 0; ci < minL; ci++) {
            if (coreT.charAt(ci) === coreK.charAt(ci)) samePos++;
        }
        let overlap = 0;
        for (let ci = 0; ci < coreT.length; ci++) {
            if (coreK.indexOf(coreT.charAt(ci)) !== -1) overlap++;
        }
        if ((samePos / maxL) >= 0.68 || (samePos >= 2 && (overlap / maxL) >= 0.75)) {
            return k.name;
        }
    }
    return nm;
}

function ensureLiveList() {
    if (isLiveList()) return true;
    if (popupStillOpen()) {
        closePopupSmart(false);
        pauseSleep(450);
        if (isLiveList()) return true;
    }
    if (feedUiHit(true) || isProfilePage(false) || isFollowListPage(false) || hasMainBottomMeTab(false)) {
        log("识别到主页/推荐/我/关注页（不是正在直播列表）→ 走自救流程");
        if (recoverToLiveList("ensureLiveList 经我→关注→直播中")) return true;
        return false;
    }
    if (readTitle() && liveRoomUiHit()) {
        log("还能读到店名且在直播间内 → 不按返回、不点 X");
        return false;
    }
    if (Date.now() - lastBackNavAt < 4500) {
        log("距上次返回不足 4.5 秒，防连按退到推荐流 → 改走自救路径回列表");
        if (recoverToLiveList("防连按返回兜底")) return true;
        return false;
    }
    log("读不到店名且不像列表页 → 按返回键退回一次（绝不点右上角 X）");
    lastBackNavAt = Date.now();
    try { back(); } catch (e) { }
    pauseSleep(1100);
    lastFeedCheckAt = 0;
    lastListChkAt = 0;
    if (isLiveList()) return true;
    if (readTitle() && liveRoomUiHit()) return false;
    if (feedUiHit(true) || isProfilePage(false) || isFollowListPage(false) || hasMainBottomMeTab(false)) {
        return recoverToLiveList("返回后落在主页/我/关注页");
    }
    return false;
}

function enterFirstRoomFromList() {
    let pts = [[0.25, 0.32], [0.75, 0.32], [0.25, 0.55], [0.75, 0.55], [0.25, 0.75]];
    for (let i = 0; i < pts.length; i++) {
        safeClick(Math.floor(W * pts[i][0]), Math.floor(H * pts[i][1]), 8, true);
        pauseSleep(1500);
        if (!isLiveList()) { markNav(); return true; }
    }
    return false;
}

function noteRecentClosedName(nm) {
    if (!nm) return;
    let now = Date.now();
    recentClosedNames = recentClosedNames.filter(function (e) { return e && (now - e.at) < 120000; });
    for (let i = 0; i < recentClosedNames.length; i++) {
        if (sameShop(recentClosedNames[i].name, nm)) { recentClosedNames[i].at = now; return; }
    }
    recentClosedNames.push({ name: nm, at: now });
    while (recentClosedNames.length > 8) recentClosedNames.shift();
}

function isRecentClosedCard(txt, excludeName) {
    if (!txt) return false;
    if (excludeName && sameShop(txt, excludeName)) return true;
    let now = Date.now();
    for (let i = 0; i < recentClosedNames.length; i++) {
        let e = recentClosedNames[i];
        if (e && (now - e.at) < 120000 && sameShop(txt, e.name)) return true;
    }
    return false;
}

/**
 * 【v28】从关注列表点一张「能进的卡」。
 *
 * 为什么重写（v25 在这版列表上是错的）：
 *   ① 实机列表是 2 列大卡片，**卡片上没有「正在直播」角标**，只有页头一个「正在直播」
 *      和分组标题「直播中」。v25 拿分组标题上方 10%H 去点 —— 那是页头和首行卡片之间的
 *      空白带（0.055~0.18H），必然点空，白等 1.5 秒才退回固定点位；
 *   ② 更麻烦的是「下播卡」：刚被我们关掉的那一间，卡片还会在列表里挂一会儿，
 *      点进去又是下播页 → 再回列表 → 又点它。escapeEndedPage 的 3/6 次刹车就是被这条圈
 *      喂出来的（明明还有别的房在播，却被判成「列表里没有可进的直播」）。
 *
 * 现在的点法：
 *   ① scanListCards() 把一屏卡片按列切成组（每组 = 一张卡，cy 落在缩略图上），
 *      从上往下点；文本里带「已结束 / 已下播」的跳过；
 *   ② 传了 excludeName（刚关掉的那间）→ 同店名的卡跳过；
 *   ③ 一屏全是废卡 → 往下翻一屏再看（最多 2 屏，别在列表里耗掉开奖时间）；
 *   ④ 还不行才退回「角标节点 → 固定点位」两条老路。
 *
 * 参数 excludeName 可以不给（开局进房时没有「刚关掉的那间」）。
 */
function enterFirstLiveCard(excludeName) {
    let ok = _enterFirstLiveCardCore(excludeName);
    if (ok) noteScriptRoom(readTitleNodeOnly() || "");
    else if (isLiveList()) noteScriptRoom("");
    return ok;
}

function _enterFirstLiveCardCore(excludeName) {
    if (!ensureLiveList()) return false;
    scrollListToTop();

    for (let round = 0; round < 2; round++) {
        let cards = [];
        try { cards = scanListCards(); } catch (e) { cards = []; }
        if (!cards || !cards.length) break;
        let tried = 0;
        for (let i = 0; i < cards.length && tried < 3; i++) {
            let c = cards[i];
            if (!c || !c.text || c.text.length < 2) continue;
            if (c.ended || c.text.indexOf("已结束") !== -1 || c.text.indexOf("已下播") !== -1) {
                if (round === 0) log("列表卡片「" + shortName(c.text) + "」已结束 → 跳过");
                continue;
            }
            if (isRecentClosedCard(c.text, excludeName)) {
                log("列表卡片「" + shortName(c.text) + "」刚下播过 → 跳过");
                continue;
            }
            tried++;
            safeClick(c.cx, c.cy, 8, true);
            pauseSleep(1500);
            if (!isLiveList()) {
                markNav();
                log("列表里点进卡片：" + shortName(c.text));
                return true;
            }
        }
        if (round === 0) {
            // 这一屏全是下播卡 / 刚关掉的那间 → 往下翻一屏再看
            log("这一屏没有能进的卡（" + cards.length + " 张）→ 往下翻一屏");
            swipe(Math.floor(W * 0.25), Math.floor(H * 0.70), Math.floor(W * 0.25), Math.floor(H * 0.36), 760);
            pauseSleep(950);
        }
    }

    // ② 老路：卡片上有「正在直播 / 直播中」角标的版本。注意要把页头和分组标题排除掉
    //   （它们也在 0.10~0.18H，v25 就是被「直播中」这三个字骗了）。
    try {
        let nodes = textContains("正在直播").find();
        if (!nodes || !nodes.length) nodes = textContains("直播中").find();
        if (nodes && nodes.length) {
            let arr = [];
            for (let i = 0; i < nodes.length; i++) {
                let b = null;
                try { b = nodes[i].bounds(); } catch (e) { continue; }
                if (!b || b.top < H * 0.185) continue;            // 页头标题 / 分组标题不算
                arr.push(b);
            }
            arr.sort(function (a, b) { return a.centerY() - b.centerY(); });
            if (arr.length) {
                let b0 = arr[0];
                let cx = (b0.centerX() < W * 0.5) ? Math.floor(W * 0.25) : Math.floor(W * 0.75);
                let cy = Math.max(Math.floor(H * 0.20), b0.top - Math.floor(H * 0.06));
                safeClick(cx, cy, 8, true);
                pauseSleep(1500);
                if (!isLiveList()) { markNav(); log("列表里点进第一张正在直播的卡"); return true; }
            }
        }
    } catch (e) { }
    return enterFirstRoomFromList();
}

/**
 * 【v28】浮窗该停哪儿：列表页在「页头与首行卡片之间的空白带」，直播间回原位。
 *   列表页 0.098H~0.15H：卡片从 0.199H 开始、分组标题在 0.155H，这一段是空的；
 *   直播间 0.58W/0.20H：店名带 0.135~0.495W/0.050~0.082H 与福袋带 0.138~0.335H 都不能碰。
 *   x 再按「窗宽」钳一次：右边缘必须留在屏内 —— v25 的「结束」被切掉一半。
 */
function floatyPosFor(list) {
    // 【v36】方案B窄窗全名版 108dp + padding 3dp ≈ 0.320W；右停 x≈0.676W 收掉右侧空边并让出更多中右视线。
    let wPx = Math.floor(W * 0.320);
    let maxX = Math.max(0, W - wPx - Math.floor(W * 0.004));
    if (list) return { x: Math.min(Math.floor(W * 0.674), maxX), y: Math.floor(H * 0.098) };
    return { x: Math.min(Math.floor(W * 0.676), maxX), y: Math.floor(H * 0.20) };
}

function floatyPlace(list) {
    floatyAtTop = !!list;
    // 正被 setFloatyVisible(false) 挪到屏幕外做 OCR → 只记状态，别把它拉回来
    if (!floatWindow || floatyHidden) return;
    try {
        ui.run(function () {
            try {
                if (!floatWindow) return;
                let p = floatyPosFor(floatyAtTop);
                floatWindow.setPosition(p.x, p.y);
            } catch (e) { }
        });
    } catch (e) { }
}

function setFloatyVisible(v) {
    if (!floatWindow) return;
    floatyHidden = !v;
    try {
        ui.run(function () {
            try {
                if (!floatWindow) return;
                if (v) {
                    let p = floatyPosFor(floatyAtTop);
                    floatWindow.setPosition(p.x, p.y);
                    floatWindow.setTouchable(true);
                } else {
                    floatWindow.setPosition(-1000, -1000);
                    floatWindow.setTouchable(false);
                }
            } catch (e) { }
        });
    } catch (e) { }
    pauseSleep(v ? 120 : 300);
}

function buildCards(items) {
    let lines = [];
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text;
        if (!t || t.length < 2) continue;
        if (t.indexOf("正在直") !== -1 || t.indexOf("直播中") !== -1 || t.indexOf("没有更多") !== -1) continue;
        // 【v28】空态文案不是卡片；「已结束」角标不能直接删行 —— 删了就认不出这张卡是下播卡，
        //   会在 enterFirstLiveCard 里又点进去。留着，分组时给整组打 ended 标记。
        if (t.indexOf("暂无直播") !== -1 || t.indexOf("暂未开播") !== -1 || t.indexOf("还没有直播") !== -1) continue;
        if (t.indexOf("已结束") !== -1) { lines.push({ text: t, x: items[i].x, y: items[i].y, end: true }); continue; }
        if (t.indexOf("已下播") !== -1) { lines.push({ text: t, x: items[i].x, y: items[i].y, end: true }); continue; }
        lines.push({ text: t, x: items[i].x, y: items[i].y, end: false });
    }
    let left = [], right = [];
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].x < W * 0.5) left.push(lines[i]); else right.push(lines[i]);
    }
    let out = [];
    let cols = [{ arr: left, cx: Math.floor(W * 0.25) }, { arr: right, cx: Math.floor(W * 0.75) }];
    for (let ci = 0; ci < cols.length; ci++) {
        let arr = cols[ci].arr;
        arr.sort(function (a, b) { return a.y - b.y; });
        let group = null;
        for (let i = 0; i < arr.length; i++) {
            let isEnd = !!arr[i].end;
            if (!group) { group = { lines: [arr[i].text], minY: arr[i].y, maxY: arr[i].y, ended: isEnd }; continue; }
            // 【v29】实测截图9：2 列大卡每行高 ~0.31H，海报文字与下方店名间隔可达 0.14~0.16H；
            //   放宽合并阈值到 0.16H（且整卡跨度 <=0.28H），防一张卡被劈成上下两张误点或漏掉 ended 标记。
            if (arr[i].y - group.maxY < H * 0.16 && (arr[i].y - group.minY) < H * 0.28) {
                group.lines.push(arr[i].text);
                group.maxY = arr[i].y;
                if (isEnd) group.ended = true;
            } else {
                let cyCard = Math.min(Math.floor(H * 0.88), Math.max(Math.floor(H * C.listCardTop),
                    Math.floor((group.minY + group.maxY) / 2)));
                out.push({ text: group.lines.join(" "), cx: cols[ci].cx, cy: cyCard, ended: !!group.ended });
                group = { lines: [arr[i].text], minY: arr[i].y, maxY: arr[i].y, ended: isEnd };
            }
        }
        if (group) {
            let cyLast = Math.min(Math.floor(H * 0.88), Math.max(Math.floor(H * C.listCardTop),
                Math.floor((group.minY + group.maxY) / 2)));
            out.push({ text: group.lines.join(" "), cx: cols[ci].cx, cy: cyLast, ended: !!group.ended });
        }
    }
    out.sort(function (a, b) { return a.cy - b.cy; });
    return out;
}

function scanListCards() {
    let items = [];
    setFloatyVisible(false);
    try {
        let top = Math.floor(H * C.listTop);
        let hh = Math.floor(H * C.listH);
        let half = Math.floor(W * 0.5);
        let l = ocrRegion(0, top, half, hh, 1.0);
        let r = ocrRegion(half, top, W - half, hh, 1.0);
        items = l.concat(r);
    } catch (e) {
    } finally {
        setFloatyVisible(true);
    }
    return buildCards(items);
}

function scrollListToTop() {
    for (let i = 0; i < 5; i++) {
        try {
            let n = textContains("直播中").boundsInside(0, Math.floor(H * 0.08), Math.floor(W * 0.42), Math.floor(H * 0.18)).findOne(40);
            if (n) return true;
        } catch (e) { }
        let res = ocrRegion(0, Math.floor(H * 0.09), Math.floor(W * 0.36), Math.floor(H * 0.070), 1.0);
        let hit = false;
        for (let k = 0; k < res.length; k++) if (res[k].text.indexOf("直播中") !== -1) hit = true;
        if (hit) return true;
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.34), Math.floor(W * 0.5), Math.floor(H * 0.72), 520);
        pauseSleep(800);
    }
    return false;
}

function atListBottom() {
    try { if (textContains("暂时没有更多了").findOne(40)) return true; } catch (e) { }
    let res = ocrRegion(Math.floor(W * 0.25), Math.floor(H * 0.86), Math.floor(W * 0.5), Math.floor(H * 0.12), 1.0);
    for (let i = 0; i < res.length; i++) {
        if (res[i].text.indexOf("没有更多") !== -1 || res[i].text.indexOf("暂时没有") !== -1) return true;
    }
    return false;
}

function enterFromListByName(targetName, budgetMs) {
    let ok = _enterFromListByNameCore(targetName, budgetMs);
    if (ok) noteScriptRoom(readTitleNodeOnly() || targetName);
    else if (isLiveList()) noteScriptRoom("");
    return ok;
}

function _enterFromListByNameCore(targetName, budgetMs) {
    if (!ensureLiveList()) return false;
    let t0 = Date.now();
    scrollListToTop();
    let rewound = false;
    for (let page = 0; page < 7; page++) {
        waitIfPaused();
        // 【v28】时间预算：下播页回列表重进时不能让「找一间房」把开奖时间烧掉。
        //   超预算就交回调用方（点第一张卡 / 收工判断）。
        if (budgetMs && Date.now() - t0 > budgetMs) {
            log("列表里找了 " + Math.round((Date.now() - t0) / 1000) + " 秒还没看到「" + shortName(targetName) + "」→ 不再找");
            break;
        }
        // 1) 无障碍节点
        let brand = cleanName(targetName).slice(0, 2);
        let nodes = null;
        try { nodes = textContains(brand).find(); } catch (e) { }
        if (nodes && nodes.length) {
            for (let i = 0; i < nodes.length; i++) {
                let t = "";
                try { t = (nodes[i].text() || "") + " " + (nodes[i].desc() || ""); } catch (e) { continue; }
                if (!sameShop(t, targetName) && !roomMatchesKeyword(t, targetName)) continue;
                let b;
                try { b = nodes[i].bounds(); } catch (e) { continue; }
                let cx = (b.centerX() < W * 0.5) ? Math.floor(W * 0.25) : Math.floor(W * 0.75);
                let cy = Math.max(Math.floor(H * 0.18), b.centerY() - 50);
                safeClick(cx, cy, 8, true);
                pauseSleep(1200);
                if (!isLiveList()) { markNav(); log("列表节点命中并进入: " + targetName); return true; }
            }
        }
        // 2) OCR 卡片
        let cards = scanListCards();
        for (let i = 0; i < cards.length; i++) {
            if (!sameShop(cards[i].text, targetName) && !roomMatchesKeyword(cards[i].text, targetName)) continue;
            safeClick(cards[i].cx, cards[i].cy, 8, true);
            pauseSleep(1200);
            if (!isLiveList()) { markNav(); log("列表OCR命中并进入: " + targetName); return true; }
        }
        // 3) 翻页
        if (atListBottom()) {
            if (!rewound) { rewound = true; scrollListToTop(); continue; }
            break;
        }
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.68), Math.floor(W * 0.5), Math.floor(H * 0.38), 850);
        pauseSleep(900);
    }
    log("列表里没找到: " + targetName);
    return false;
}

/**
 * 【v9】按指定距离滑一格并读回标题。常规巡查与边界强刷共用这一套读法，
 * 只有手势距离不同（强刷要用 edgeSwipePct 冲出关注流）。
 * before 可传入已经读到的当前店名，省一次读屏。
 */
function _slideTitleUnmoved(name, before, loose) {
    if (!name) return true;
    if (!before) return false;
    return loose ? (cleanName(name) === cleanName(before)) : sameShop(name, before);
}

function _slideWaitTitle(before, loose) {
    pauseSleep(loose ? 300 : 320);
    let waits = [140, 140];
    for (let i = 0; i < waits.length; i++) {
        let nodeNm = _readTitleNode(loose);
        if (nodeNm && !_slideTitleUnmoved(nodeNm, before, loose)) return nodeNm;
        pauseSleep(waits[i]);
    }
    dropFrame();
    let name = loose ? readTitleLoose() : readTitle();
    if (_slideTitleUnmoved(name, before, loose)) {
        pauseSleep(360);
        dropFrame();
        name = loose ? readTitleLoose() : readTitle();
    }
    return name;
}

function slideByPct(dirn, pct, before, yBias) {
    waitIfPaused();
    let b = before || readTitle();
    if (popupLikelyOpenQuick() && isFudaiPopupOpenFast()) closePopup();
    swipeOnePct(dirn, pct, null, yBias);
    markNav();                  // 换房计时：清空推荐流/列表旧缓存 + 清除旧弹窗缓存
    dropFrame();
    return _slideWaitTitle(b, false);
}

function slideOne(dirn) {
    return slideByPct(dirn, swipePctCfg());
}

/**
 * 【v21】「宽松标题」：只把标题带里的字读出来，不判断「像不像店名」。
 *
 * 为什么需要：第一趟（nameSweep）要靠「标题变了没有」判断这一滑到底翻动了没有。
 *   readTitle() 会走 isPlausibleTitle —— 2~4 字短品牌名（化氏 / 天元）在还没进 order
 *   之前会被拒，返回空串。于是「画面明明换了」也被判成「没翻动」，
 *   第一趟就在第 4 间之前收工 —— 这是「设 6 间只登记 3 间」的一条真实路径。
 *   合法性校验只在「要不要写进 order」时做，不要拿它判翻页。
 */
function readTitleLoose() {
    let nodeNm = _readTitleNode(true);
    if (nodeNm) return nodeNm;
    return _readTitleOcr(true);
}

/** 滑一格并用「宽松标题」读回来（只给第一趟用） */
function slideByPctLoose(dirn, pct, beforeRaw, yBias) {
    waitIfPaused();
    if (popupLikelyOpenQuick() && isFudaiPopupOpenFast()) closePopup();
    swipeOnePct(dirn, pct, null, yBias);
    lastNavAt = Date.now();
    dropFrame();
    return _slideWaitTitle(beforeRaw, true);
}

/**
 * 【v21】「画面翻动了没有」：两个判据都成立才算翻动（比只看一种更抗 OCR 噪声）。
 *   ① cleanName 完全一样 → 没翻动（读字顺序/空格造成的假变化）；
 *   ② sameShop 认为同一家店 → 没翻动（"汉鼎官方旗舰店" 被读成 "汉鼎官方旗舰" 这类）。
 *   宁可把噪声当成"没翻动"再滑一次（slideProbeLoose 会加大距离重试），
 *   也不要把噪声当成"新房间"写进名录 —— 假房间比少一间更难救。
 */
function looksMovedTitle(nowName, beforeName) {
    if (!nowName) return false;
    if (!beforeName) return true;
    if (cleanName(nowName) === cleanName(beforeName)) return false;
    if (sameShop(nowName, beforeName)) return false;
    return true;
}

/**
 * 【v21】第一趟专用：判「翻动了没有」只看「原始标题变了没有」，不看它像不像店名。
 * 其余几何与 slideProbe 一致（第一次滑空 → 抬高起手点 + 加 6% 距离再滑一次）。
 */
function slideProbeLoose(dirn, beforeRaw, pct) {
    let b = beforeRaw || "";
    let p0 = pct || swipePctCfg();
    // 出手前先轻量快检有没有弹窗：已关弹窗零 OCR 秒过，绝不额外烧 2 秒全带 OCR
    if (popupLikelyOpenQuick()) {
        log("滑动前发现弹窗还开着，先关掉再滑");
        closePopupSmart(false, false);
        pauseSleep(260);
    }
    let n1 = slideByPctLoose(dirn, p0, b);
    if (looksMovedTitle(n1, b) && !feedUiHit(false)) {
        return { moved: true, name: n1, raw: n1, tries: 1 };
    }
    // 【v28】同上：没翻动 + 下播页 → 回列表重进，别判成「到底了」
    if (isEndedPage(true)) {
        log("⚠ 滑动落到「直播已结束」页 → 回关注列表重进");
        escapeEndedPage(null, "");
        return { moved: false, name: "", raw: "", tries: 1, ended: true };
    }
    // 【v29】防止从列表末尾滑出关注流进入抖音「推荐视频」：一旦命中推荐/关注流立刻停手自救，绝不继续往下滑！
    if (feedUiHit(true)) {
        log("⚠ 滑动滑出关注直播流（识别到推荐/关注流）→ 停止下滑并自救回列表");
        recoverToLiveList("slideProbeLoose 滑入推荐流");
        return { moved: false, name: "", raw: "", tries: 1, ended: true, feed: true };
    }
    pauseSleep(random(240, 380));
    let n2 = slideByPctLoose(dirn, Math.min(SWIPE_PCT_MAX, p0 + 6), b, -0.06);
    if (looksMovedTitle(n2, b) && !feedUiHit(false)) {
        return { moved: true, name: n2, raw: n2, tries: 2 };
    }
    if (isEndedPage(true)) {
        log("⚠ 补滑落到「直播已结束」页 → 回关注列表重进");
        escapeEndedPage(null, "");
        return { moved: false, name: "", raw: "", tries: 2, ended: true };
    }
    if (feedUiHit(true)) {
        log("⚠ 补滑后落入推荐/关注流 → 停止下滑并自救回列表");
        recoverToLiveList("slideProbeLoose 二次滑入推荐流");
        return { moved: false, name: "", raw: "", tries: 2, ended: true, feed: true };
    }
    return { moved: false, name: n2 || "", raw: n2 || "", tries: 2 };
}

/**
 * 【v15】「滑不动」不再一次定生死。
 *
 * 证据：log_leidian_20261124.log 里 5 次「到关注流边界了」，4 次都发生在
 *   报名弹窗刚关掉 3~6 秒（01:08:53 / 02:18:40 / 02:51:19 / 13:57:38）。
 *   那几秒里福袋弹窗还在淡出，手势被它吃掉 → 被判成「本房是最后一间」。
 *   后果不是少看一间：开局巡查只剩 1 间房，之后整局钉在这一间等 8 分钟，
 *   再也不去别的直播间 —— 用户看到的就是这个现象。
 *
 * 现在的规矩：
 *   ① 出手前先确认弹窗真的关掉了；
 *   ② 第一次滑空 → 清障 + 起手点略上移至 0.44H（远离顶部横幅与底部评论区）+ 加 6% 距离 再滑一次；
 *   ③ 两次都滑空才叫「翻不动」，由调用方再决定要不要反向确认。
 */
function slideProbe(dirn, here, pct) {
    let hn = (here && here.name) ? here.name : here;
    let p0 = pct || swipePctCfg();
    // ① 零 OCR 快检：若弹窗确实还开着才关，已关掉时直接毫秒级起滑（不再每滑一次跑 0.67H 全带 OCR）
    if (popupLikelyOpenQuick()) {
        log("滑动前发现弹窗还开着，先关掉再滑");
        closePopupSmart(false, false);
        pauseSleep(260);
    }
    let n1 = slideByPct(dirn, p0, hn);
    if (n1 && !sameShop(n1, hn) && !feedUiHit(false)) return { moved: true, name: n1, tries: 1 };
    if (isEndedPage(true)) {
        log("⚠ 滑动落到「直播已结束」页 → 回关注列表重进");
        escapeEndedPage(null, "");
        return { moved: false, name: "", tries: 1, ended: true };
    }
    if (feedUiHit(true)) {
        log("⚠ 滑动滑出关注直播流（识别到推荐/关注流）→ 停止下滑并自救回列表");
        recoverToLiveList("slideProbe 滑入推荐流");
        return { moved: false, name: "", tries: 1, ended: true, feed: true };
    }

    // ② 换几何重滑：起手点抬高 6%H（至 0.44H）、距离 +6%
    if (popupLikelyOpenQuick() || popupBlockingQuick()) {
        log("第一次没翻动，先清掉挡路的弹窗再试");
        closePopupSmart(false, true);
        pauseSleep(320);
    } else {
        pauseSleep(random(200, 320));
    }
    let n2 = slideByPct(dirn, Math.min(SWIPE_PCT_MAX, p0 + 6), null, -0.06);
    if (n2 && !sameShop(n2, hn) && !feedUiHit(false)) return { moved: true, name: n2, tries: 2 };
    if (isEndedPage(true)) {
        log("⚠ 补滑落到「直播已结束」页 → 回关注列表重进");
        escapeEndedPage(null, "");
        return { moved: false, name: "", tries: 2, ended: true };
    }
    if (feedUiHit(true)) {
        log("⚠ 补滑滑出关注直播流 → 停止下滑并自救回列表");
        recoverToLiveList("slideProbe 二次滑入推荐流");
        return { moved: false, name: "", tries: 2, ended: true, feed: true };
    }
    return { moved: false, name: n2 || "", tries: 2 };
}

function isFudaiPopupOpenFast() {
    try {
        if (textContains("一键发表评论").findOnce()) return true;
        if (textContains("开奖结束").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.90)).findOnce()) return true;
        if (textContains("本场已结束").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.90)).findOnce()) return true;
    } catch (e) { }
    if (hasLiveInputQuick() && !findJoinButtonByBand() && !hasFudaiPopupNodeQuick()) return false;
    let top = Math.floor(H * C.popupTop);
    let items = ocrRegion(0, top, W, Math.floor(H * C.popupH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    let hit = 0;
    for (let k = 0; k < STRUCT_KWS.length; k++) if (full.indexOf(STRUCT_KWS[k]) !== -1) hit++;
    if (hit >= 2) return true;
    if ((full.indexOf("超级福袋") !== -1 || full.indexOf("福袋") !== -1) &&
        (full.indexOf("开奖结束") !== -1 || full.indexOf("本场已结束") !== -1 || full.indexOf("已开奖") !== -1 || full.indexOf("查看全部名单") !== -1)) {
        return true;
    }
    return false;
}

/**
 * 【v5】超便宜的「有没有弹窗挡着滑动」判断：只查无障碍节点，不做 OCR。
 * 快速转场里每一步都要判，OCR 一次 0.4~1 秒，用它就把省下来的时间又赔进去了。
 */
let _pinkFalseGuard = { at: 0, y: 0, room: "", logAt: 0 };

function resetPinkFalseGuard() {
    _pinkFalseGuard.at = 0;
    _pinkFalseGuard.y = 0;
    _pinkFalseGuard.room = "";
}

function recordFalsePinkCheck(room, pb) {
    let now = Date.now();
    let rname = (room && room.name) ? room.name : (curName || "");
    _pinkFalseGuard.at = now;
    _pinkFalseGuard.y = (pb && pb.y > 0) ? pb.y : 0;
    _pinkFalseGuard.room = rname;
    if (now - _pinkFalseGuard.logAt > 25000) {
        _pinkFalseGuard.logAt = now;
        log("[" + (rname || "?") + "] 粉紫像素复核无结果/券弹窗（看板/服饰干扰），6秒内跳过底部点击");
    }
}

function isPinkCheckSuppressed(pb, nearDraw) {
    if (nearDraw) return false;
    if (!_pinkFalseGuard.at || (Date.now() - _pinkFalseGuard.at) >= 6000) return false;
    if (_pinkFalseGuard.room && curName && _pinkFalseGuard.room !== curName) return false;
    if (pb && _pinkFalseGuard.y > 0 && Math.abs(_pinkFalseGuard.y - pb.y) >= H * 0.08) return false;
    return true;
}

function isCommentActionMenuOpen() {
    try {
        let card = textContains("资料卡").boundsInside(0, Math.floor(H * 0.50), W, Math.floor(H * 0.88)).findOnce();
        if (!card) return false;
        if (textContains("@TA").boundsInside(0, Math.floor(H * 0.55), W, Math.floor(H * 0.90)).findOnce()) return true;
        if (textContains("不喜欢").boundsInside(0, Math.floor(H * 0.55), W, Math.floor(H * 0.90)).findOnce()) return true;
    } catch (e) { }
    return false;
}

function dismissCommentActionMenuIfOpen() {
    if (!isCommentActionMenuOpen()) return false;
    log("⚠ 检测到误开的评论操作栏（资料卡/@TA）→ 点上方安全空白收起");
    safeClick(Math.floor(W * 0.50), Math.floor(H * 0.255), 6, true);
    pauseSleep(260);
    dropFrame();
    return true;
}

function hasLiveRoomMarkersInText(full) {
    if (!full) return false;
    return /(说点什么|聊两句|讲解中|小时榜|正在讲解|加入直播间|资料卡|@TA)/.test(full);
}

function classifyBlockingPopupText(items) {
    let raw = "";
    for (let i = 0; i < (items ? items.length : 0); i++) raw += (items[i].text || "") + " ";
    let full = raw.replace(/[\s\u00a0\u3000]+/g, "");
    if (!full) return { ok: false, kind: "", full: "", hint: null };
    let hint = buildCloseHint(items);
    let liveMarkers = hasLiveRoomMarkersInText(full);
    let strongResultModal = /(未中奖|好运在路上|没有中奖|谢谢参与|等1人抽中|查看全部名单|填写地址|收货地址|去填写)/.test(full);
    if (strongResultModal) return { ok: true, kind: "RESULT", full: full, hint: hint };
    if (/(我知道了|知道了|差一点)/.test(full) && !liveMarkers) return { ok: true, kind: "RESULT", full: full, hint: hint };
    let strongCouponModal = /(领取并使用|开心收下|开心领取)/.test(full);
    if (strongCouponModal) return { ok: true, kind: "COUPON", full: full, hint: hint };
    if ((/(立即使用|去使用|恭喜获得|恭喜领取|已放入卡包|券包|去凑单|领取成功)/.test(full) || isCouponPopup(full)) && !liveMarkers) {
        return { ok: true, kind: "COUPON", full: full, hint: hint };
    }
    let strongFudaiModal = /(超级福袋|福袋奖品|一键发表评论|请勿离开直播间|抖音月付|领月付|月付额度|月付新客|月付立减|信用付款)/.test(full);
    if (strongFudaiModal) return { ok: true, kind: "FUDAI", full: full, hint: null };
    if (/(任务已完成|开奖结束|本场已结束|已开奖|后开奖)/.test(full) && !liveMarkers) {
        return { ok: true, kind: "FUDAI", full: full, hint: null };
    }
    if (/立即领取/.test(full) && !liveMarkers) return { ok: true, kind: "RESULT", full: full, hint: hint };
    return { ok: false, kind: "", full: full, hint: null };
}

function verifyBlockingPopupModal(pb) {
    let kn = findKnowNode();
    if (kn) {
        resetPinkFalseGuard();
        return { ok: true, kind: "RESULT", hint: { btnX: kn.x, btnY: kn.y, btnText: "我知道了" } };
    }
    try {
        if (textContains("一键发表评论").findOne(22) ||
            textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, Math.floor(H * 0.96)).findOne(20) ||
            textContains("超级福袋").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(20) ||
            textContains("开奖结束").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(20) ||
            textContains("本场已结束").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(20)) {
            resetPinkFalseGuard();
            return { ok: true, kind: "FUDAI", hint: null };
        }
    } catch (e) { }
    if (dismissCommentActionMenuIfOpen()) {
        recordFalsePinkCheck(null, pb);
        return { ok: false, wasCommentSheet: true, hint: null };
    }
    let items = ocrRegion(0, Math.floor(H * 0.22), W, Math.floor(H * 0.64), 1.0);
    let cls = classifyBlockingPopupText(items);
    if (cls.ok) {
        resetPinkFalseGuard();
        if (!cls.hint && pb && (cls.kind === "RESULT" || cls.kind === "COUPON")) {
            cls.hint = { btnX: pb.x, btnY: pb.y, btnText: "", verifiedModal: true };
        } else if (cls.hint) {
            cls.hint.verifiedModal = true;
        }
        return cls;
    }
    recordFalsePinkCheck(null, pb);
    return { ok: false, kind: "", hint: null };
}

function popupBlockingQuick(checkCup) {
    try {
        if (textContains("一键发表评论").findOnce()) return true;
        if (textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOnce()) return true;
    } catch (e) { }
    if (checkCup) {
        let pb = findPinkButton();
        if (pb && !isPinkCheckSuppressed(pb, false)) return true;
    }
    return false;
}

/** 【v37/v38】清理挡住滑动或主循环的结果/券弹窗（必先核实确为弹窗再点击，绝不因粉紫背景误点弹幕） */
function clearBlockingResultPopup(room, allowSettlement, presetHint) {
    if (dismissCommentActionMenuIfOpen()) return false;
    let pb = findPinkButton();
    let hasNode = false;
    try {
        hasNode = !!(textContains("一键发表评论").findOne(20) ||
            textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(20));
    } catch (e) { }
    if (!hasNode && !pb && !presetHint) return false;
    if (allowSettlement && room && room.endAt > 0) {
        let now = Date.now();
        if (now >= room.endAt - 15000 && now <= room.endAt + 180000) {
            let rr = handleResult(room, true);
            if (rr === "TIMEBUG") return "TIMEBUG";
            if (rr !== "NONE") {
                resetRoomBag(room);
                return rr;
            }
        }
    }
    let vm = presetHint ? { ok: true, kind: "RESULT", hint: presetHint } : verifyBlockingPopupModal(pb);
    if (!vm || !vm.ok) return false;
    let closedAction = false;
    if (vm.kind === "FUDAI") {
        closedAction = !!closePopupSmart(false, false);
        if (closedAction) pauseSleep(240);
    } else if (vm.hint && closeResultFast(vm.hint)) {
        closedAction = true;
    } else {
        closedAction = !!closePopupSmart(false, vm.kind === "COUPON");
        if (closedAction) pauseSleep(260);
    }
    if (!presetHint && pb) {
        let hasNodeAfter = false;
        try {
            hasNodeAfter = !!(textContains("一键发表评论").findOne(18) ||
                textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(18));
        } catch (e) { }
        let pbAfter = hasNodeAfter ? null : findPinkButton();
        if (!closedAction || (!hasNodeAfter && pbAfter && Math.abs(pbAfter.y - pb.y) < H * 0.05 && !popupStillOpen(false))) {
            if (!hasNodeAfter) recordFalsePinkCheck(room, pb);
            return false;
        }
    }
    return closedAction ? "CLEARED" : false;
}

/**
 * 【v5】快速转场：已知目标在 order 里的位置 → 连滑 N 格，中途一次都不识别。
 *
 * 旧版 travelTo 每经过一间房都要 readTitle（OCR/节点）+ isFudaiPopupOpenFast（整条弹窗带 OCR），
 * 实测一格 2.5~3.5 秒；目标在 4 间房之外时，光路上就烧掉 10~14 秒，
 * 而这 14 秒往往正好是「够不够赶上看开奖」的那 14 秒。
 *
 * 落地后只校验一次：读标题 → 对上就更新游标返回；
 * 对不上就按当前位置重算还要滑几格再补一轮（最多 3 轮）；
 * 读不到标题 / 落在完全未知的位置 → 返回 false，由慢速 travelTo 兜底（那套逻辑没动）。
 */
function travelToFast(targetName, ti, hi) {
    let d = ti > hi ? 1 : -1;
    let steps = travelStepCount(hi, ti);
    let beforeName = readTitle();     // 【v23】出发时画面在哪一间，用来判「一格都没动」
    let lastSteps = -1;
    let stallCnt = 0;
    let didQuickComp = false;
    // 【v29】设置 6~7 间房时某间下播会使队列缩水，一口气盲滑 5~6 格极易直接滑出关注流跌进「推荐视频」！
    //   每次连滑封顶 3 格 → 立刻停下来核对「是不是下播页 / 是不是推荐流 / 真实房间位置」，最多 4 轮。
    for (let attempt = 0; attempt < 4; attempt++) {
        if (steps <= 0) return true;
        waitIfPaused();
        monthPayGuard(800);
        if (popupBlockingQuick(!hasLiveInputQuick())) {
            if (clearBlockingResultPopup(null, false)) {
                log("快速转场前已关掉挡路的弹窗");
                pauseSleep(260);
            }
        }
        if (detectProductOverlay(false)) {
            escapeProductOverlay("快速转场前见商品浮层");
        }
        let burst = Math.min(steps, 3);
        for (let i = 0; i < burst; i++) {
            waitIfPaused();
            swipeOne(d);
            pauseSleep(random(250, 350));
        }
        markNav();
        dropFrame();

        // 【v34 提速】先跑零 OCR 节点检查 + 轻量读标题，确认已在正常直播间就直接衔接下一批，
        //   省掉每站固定跑 56%H 全屏下播 OCR + 双路推荐流 OCR 导致的 8~11 秒中途停顿！
        if (isEndedPageFast()) {
            log("⚠ 快速转场落到下播页（目标「" + shortName(targetName) + "」）");
            escapeEndedPage(null, targetName);
            return false;
        }
        let feedFast = feedUiNodeFast();
        if (feedFast.hit) {
            log("⚠ 快速转场滑出直播流（" + feedFast.why + "）→ 立即中止并自救回列表");
            recoverToLiveList("travelToFast 滑入推荐流");
            return false;
        }
        if (detectProductOverlay(false)) {
            escapeProductOverlay("快速转场后见商品浮层");
        }

        // 落地校验：【合】240ms 起轮询无障碍标题，未出再走 OCR 兜底
        pauseSleep(240);
        dropFrame();
        let name = "";
        for (let k = 0; k < 3; k++) {
            name = _readTitleNode(false);
            if (name && (!beforeName || !sameShop(name, beforeName))) break;
            if (k < 2) pauseSleep(130);
        }
        if (!name || (beforeName && sameShop(name, beforeName))) {
            name = readTitle();
        }
        if (!name || (beforeName && sameShop(name, beforeName))) {
            if (isEndedPage(true)) {
                log("⚠ 快速转场落点实为下播页（目标「" + shortName(targetName) + "」）");
                escapeEndedPage(null, targetName);
                return false;
            }
            if (feedUiHit(true)) {
                log("⚠ 快速转场落点进入推荐/关注流 → 立即中止并自救回列表");
                recoverToLiveList("travelToFast 滑入推荐流");
                return false;
            }
            if (!didQuickComp && !detectProductOverlay(false)) {
                didQuickComp = true;
                swipeOnePct(d, Math.min(SWIPE_PCT_MAX, swipePctCfg() + 3), null, -0.05);
                markNav();
                dropFrame();
                pauseSleep(340);
                name = readTitle();
            }
        }
        if (name && !findRoomByName(name) && feedUiHit(false)) {
            log("⚠ 落点在推荐流（「" + shortName(name) + "」误读）→ 立即自救回列表");
            recoverToLiveList("travelToFast 落点推荐流");
            return false;
        }
        if (name && sameShop(name, targetName)) {
            curPos = ti; curName = name;
            if (order[ti]) order[ti] = name;
            return true;
        }
        if (!name) {
            if (detectProductOverlay(true)) {
                escapeProductOverlay("快速转场落点卡在商品页");
                return false;
            }
            log("快速转场后读不到店名，改逐格/自救");
            return false;
        }
        if (beforeName && sameShop(name, beforeName)) {
            if (detectProductOverlay(true)) {
                escapeProductOverlay("快速转场原地卡在商品页");
                return false;
            }
            log("快速转场：滑了 " + burst + " 格画面没动（已在边界/手势被吃掉）→ 放弃本次前往");
            return false;
        }
        let ni = indexInOrder(name);
        if (ni === -1) {
            syncOrder(name, d, false);
            ni = curPos;
        } else {
            curPos = ni; curName = name;
        }
        if (ni === ti) return true;
        if (ni === -1) return false;
        let nextSteps = travelStepCount(ni, ti);
        if (steps <= 3 && nextSteps >= lastSteps && lastSteps > 0) {
            stallCnt++;
            if (stallCnt >= 2) {
                log("快速转场：连续两次未能推进（剩 " + nextSteps + " 格），放弃本次前往");
                return false;
            }
        } else {
            stallCnt = 0;
        }
        lastSteps = nextSteps;
        steps = nextSteps;
        d = ti > ni ? 1 : -1;
        log("快速转场进度：现在 " + shortName(name) + "，距目标还差 " + steps + " 格");
        beforeName = name;
    }
    return false;
}

function travelTo(targetName) {
    let ok = _travelToCore(targetName);
    act("move", (ok ? "到达 " : "未到达 ") + shortName(targetName), ok ? 1 : -1);
    noteScriptRoom(ok ? (readTitleNodeOnly() || curName || targetName) : (readTitleNodeOnly() || curName || ""));
    return ok;
}

function _travelToCore(targetName) {
    act("move", "前往 " + shortName(targetName), 0);
    let here0 = readTitle();
    if (here0 && sameShop(here0, targetName) && !feedUiHit(false)) { log("到达: " + shortName(targetName)); return true; }

    let ti0 = indexInOrder(targetName);
    if (storage.get("fastTravel", true) && ti0 !== -1 && here0) {
        let hi0 = indexInOrder(here0);
        let fastSteps = (hi0 !== -1) ? travelStepCount(hi0, ti0) : 99;
        if (hi0 !== -1 && hi0 !== ti0 && fastSteps <= 14) {
            log("→ 快速前往 " + shortName(targetName) + "（" + fastSteps + " 格，分批直达）");
            if (travelToFast(targetName, ti0, hi0)) {
                log("到达: " + shortName(targetName) + "（快速）");
                return true;
            }
            if (Date.now() - lastEndedEscapeAt < 6000) {
                if (curName && sameShop(curName, targetName)) {
                    log("下播页已处理，已从列表重进「" + shortName(targetName) + "」");
                    return true;
                }
                let trEnded = targetName ? findRoomByName(targetName) : null;
                if ((trEnded && trEnded.closed) || isLiveList() || feedUiHit(false)) {
                    log("下播页已处理（目标「" + shortName(targetName) + "」已下播或不在流内），本次前往中止");
                    return false;
                }
                log("快速转场途经下播页已滑过 → 改逐格前往「" + shortName(targetName) + "」");
            }
            if (isLiveList() || feedUiHit(true)) {
                log("快速转场结束后不在直播流内（列表/推荐流），交给调度处理");
                if (feedUiHit(false) && !isLiveList()) recoverToLiveList("travelTo 快速转场后见推荐流");
                return false;
            }
            log("快速转场没到位，改逐格走");
        }
    }

    log("→ 前往 " + shortName(targetName));
    let travelT0 = Date.now();
    let travelBudget = cfgNum("travelBudgetSec", 20, 8, 60) * 1000;
    let blankSlideStreak = 0;
    for (let step = 0; step < 10; step++) {
        waitIfPaused();
        if (Date.now() - travelT0 > travelBudget) {
            log("⚠ 转场超预算（" + Math.round((Date.now() - travelT0) / 1000) +
                " 秒还没到 " + shortName(targetName) + "），放弃本次前往");
            return false;
        }
        monthPayGuard();
        if (popupBlockingQuick(true)) {
            if (clearBlockingResultPopup(null, false)) {
                log("转场途中已关掉挡路的结果/券弹窗");
                pauseSleep(280);
            }
        }
        if (detectProductOverlay(false) && escapeProductOverlay("转场途中商品页")) continue;
        let here = readTitle();
        if (here) blankSlideStreak = 0;
        if (here && sameShop(here, targetName) && !feedUiHit(false)) { log("到达: " + shortName(targetName)); return true; }
        if (!here && isLiveList()) {
            if (enterFromListByName(targetName)) return true;
            continue;
        }
        if (isEndedPage(true)) {
            escapeEndedPage(curName ? findRoomByName(curName) : null, targetName, dir);
            return false;
        }
        if (feedUiHit(true)) {
            recoverToLiveList("travelTo 途中发现推荐流");
            return false;
        }
        let d = dir;
        let ti = indexInOrder(targetName);
        let hi = here ? indexInOrder(here) : -1;
        if (ti !== -1 && hi !== -1 && ti !== hi) d = (ti > hi) ? 1 : -1;
        if (hi !== -1) { curPos = hi; curName = here; }

        let after = slideOne(d);
        if (!after) {
            if (detectProductOverlay(true) && escapeProductOverlay("转场滑空商品页")) { blankSlideStreak = 0; continue; }
            let endedDirect = isEndedPage(true);
            let endedConfirm = !endedDirect ? pageLooksEnded() : "";
            if (endedConfirm) endedConfirm = confirmRoomClosed();
            if (endedDirect || endedConfirm) {
                log("⚠ 前往「" + shortName(targetName) + "」途中落到下播页");
                let eRes = escapeEndedPage(here ? findRoomByName(here) : null, targetName, d, endedConfirm);
                let trEnd = findRoomByName(targetName);
                if (trEnd && trEnd.closed) return false;
                if (eRes === "OK" && curName && sameShop(curName, targetName)) return true;
                if (eRes === "OK") { blankSlideStreak = 0; continue; }
                return false;
            }
            if (feedUiHit(true)) {
                log("⚠ 前往「" + shortName(targetName) + "」滑入推荐流 → 回列表自救");
                recoverToLiveList("travelTo slideOne 滑入推荐流");
                return false;
            }
            if (!here) {
                blankSlideStreak++;
                if (blankSlideStreak >= 2) {
                    log("⚠ 转场连续 2 步滑空且均读不到标题 → 提前中止交回主循环处理");
                    return false;
                }
            }
            continue;
        }
        blankSlideStreak = 0;
        if (here && sameShop(after, here)) {
            let after2 = slideOne(-d);
            if (after2 && !sameShop(after2, here) && !feedUiHit(false)) {
                let trim = trimOrderAtBoundary(here, d, targetName,
                    d > 0 ? "关注流底部收缩(无此房)" : "关注流顶部收缩(无此房)");
                dir = -d;
                syncOrder(after2, -d, true, hi);
                if (sameShop(after2, targetName)) return true;
                let trTrim = targetName ? findRoomByName(targetName) : null;
                if (trim.targetDropped || (trTrim && trTrim.closed) || (targetName && indexInOrder(targetName) === -1)) {
                    log("🎯 边界确认「" + shortName(targetName) + "」已不在直播流，提前结束前往（免无效往返）");
                    return false;
                }
                continue;
            }
            if (isEndedPage(true)) {
                escapeEndedPage(findRoomByName(here), targetName, d);
                return false;
            }
            log("上下滑都翻不了页（可能到关注流边界了），放弃这次前往，绝不点 X 退房");
            let rbB = findRoomByName(here);
            if (rbB && !rbB.tailAt) { rbB.tailAt = Date.now(); }
            return false;
        }
        if (feedUiHit(false)) {
            recoverToLiveList("travelTo 落点疑似推荐流");
            return false;
        }
        dir = d;
        syncOrder(after, d, !!here, hi);
        if (sameShop(after, targetName)) return true;
        let trStep = targetName ? findRoomByName(targetName) : null;
        if ((trStep && trStep.closed) || (targetName && indexInOrder(targetName) === -1)) {
            log("🎯 单步切房跳过后，「" + shortName(targetName) + "」已标下播，中止本次前往");
            return false;
        }
    }
    return false;
}

// ==================== 12. 房间访问 / 报名 / 锁房 ====================

function waitBagInRoom(room, maxWaitMs) {
    let now = Date.now();
    room.visitCount++;
    act("bag", "等袋 " + shortName(room.name), 0);
    // 【v4】进来就算「看过」：否则 pickTimeGapRoom 会因为 lastCheckedAt 还是旧值，
    // 刚走又把同一间挑出来，来回打转。
    room.lastCheckedAt = now;
    let waitMs;
    // 【v7】默认等袋 12 → 16 秒：实测滑进新房间后福袋要 12~15 秒才渲染出来，
    // 旧值 12 秒正好卡在边缘，经常「袋子刚出现，脚本已经判成没袋走人」。
    let enterSec = parseInt(storage.get("enterWaitSec", 14), 10) || 14;
    let shortKnownOrNone = (room.bagState === "SEEN" && room.endAt > now) ||
        (room.bagState === "NONE" && room.noneUntil > now) ||
        (now < (room.timeBugUntil || 0));
    if (shortKnownOrNone) waitMs = 3500;
    else waitMs = enterSec * 1000;
    // 【v30】只有弹窗读到过开奖时间（endAtSrc === "popup"）且距结束>30秒才叫「已知袋」
    let knownBag = (room.endAtSrc === "popup") && room.endAt > now + 30000;
    if (knownBag) {
        waitMs = Math.min(waitMs, cfgNum("knownBagWaitMs", 4000, 2000, 10000));
    }
    // 【合】只有未知未判房刚换房时才保底等待渲染；已判 NONE / SEEN 房不再被 16 秒地板强拉回去！
    let sinceNav = now - lastNavAt;
    if (lastNavAt > 0 && sinceNav < 14000 && !knownBag && !shortKnownOrNone) {
        waitMs = Math.max(waitMs, 14000 - sinceNav);
    }
    // 【v7】专门来「登记时间」的房：给足 18 秒。旧版只等 12 秒，读不到就回原房，
    // 45~90 秒后又来 —— 这就是「2 号 ↔ 3 号房无限来回」的直接原因。
    if (room.visitPurpose === "timegap") {
        waitMs = Math.max(waitMs, cfgNum("timeGapWaitSec", 18, 12, 40) * 1000);
    }
    // 别的房间马上要开奖时，用短等待，别在这里耗 12 秒
    if (maxWaitMs && maxWaitMs > 0 && maxWaitMs < waitMs) waitMs = maxWaitMs;

    // 【v29 优化】不在进房前盲等 1200ms 才开始扫像素袋身：像素查找零误触、直接开扫；
    //   仅在 findFudai 内部对「无洋红的纯文字兜底」保留前 1.5s 防误点窗口（不拖慢真福袋）。
    let wk = Math.round(waitMs / 1000) + "|" + (knownBag ? 1 : 0) + "|" + (maxWaitMs ? 1 : 0);
    if (room.lastWaitLogKey !== wk || Date.now() - (room.lastWaitLogAt || 0) > 60000) {
        room.lastWaitLogKey = wk;
        room.lastWaitLogAt = Date.now();
        log("[" + room.name + "] 本轮等袋预算 " + Math.round(waitMs / 1000) + " 秒" +
            (knownBag ? "（已知袋，豁免 16 秒地板）" : "") +
            (maxWaitMs ? "（赶开奖压缩）" : ""));
    }
    let start = Date.now();
    let endChk = 0;
    let titleChk = start;
    let scanCnt = 0;
    while (Date.now() - start < waitMs) {
        waitIfPaused();
        if (manualPending()) return null;
        monthPayGuard(1500);
        // 【v41/合】零 OCR 每 1.5 秒检查无障碍标题：一旦发现人手动切去别房，立刻脱身不再傻等
        if (Date.now() - titleChk >= 1500) {
            titleChk = Date.now();
            let nt = readTitleNodeOnly();
            if (nt && !sameShop(nt, room.name) && !feedUiNodeFast().hit) {
                log("👤 [" + shortName(room.name) + "] 等袋期间检测到手动滑到「" + shortName(nt) + "」→ 提前切往新房");
                return null;
            }
        }
        if (Date.now() - endChk >= 4000) {
            endChk = Date.now();
            if (isEndedPageFast()) {
                let nmE = readEndedName();
                if (nmE && !sameShop(nmE, room.name)) {
                    log("⚠ 下播页上的店名是「" + shortName(nmE) + "」，不是「" + shortName(room.name) +
                        "」→ 不删本房，回关注列表");
                }
                escapeEndedPage(room, "");
                return null;
            }
            if (pageLooksEndedFast() && !readTitle()) {
                let ckE = confirmRoomClosed();
                if (ckE) { markRoomClosed(room, ckE); return null; }
            }
        }
        // 【v29 提速】若像素探测命中 ic，直接传给 findFudai(..., ic) 复用，不再二次扫描像素！
        scanCnt++;
        let b = null;
        if (scanCnt % 4 === 1) {
            b = findFudai(false, 0);
        } else {
            let ic = findBagIcon(0);
            if (ic) b = findFudai(false, 0, ic);
        }
        if (b) {
            let navSettled = (!lastNavAt || (Date.now() - lastNavAt) >= 650);
            if (navSettled && (b.fastConfirmed || b.src === "node" || b.src === "pill" || b.src === "text")) {
                if (!stillInRoom(room, "进房等袋")) {
                    markNeedRevisit(room, "等袋时位置被挪走");
                    return null;
                }
                return b;
            }
            // 低置信或刚切入过渡帧：只补一次极短 160ms 复核
            pauseSleep(160);
            dropFrame();
            let ic2 = findBagIcon(0);
            let b2 = null;
            if (ic2) {
                let sameSpot = Math.abs(ic2.x - b.x) < W * 0.04 && Math.abs(ic2.y - b.y) < H * 0.04;
                if (sameSpot) {
                    b2 = {
                        x: ic2.x, y: ic2.y, remainSec: b.remainSec || 0, tag: b.tag,
                        state: b.state || "", src: b.src, iconRatio: ic2.iconRatio, org: ic2.org || 0,
                        fastConfirmed: !!(b.fastConfirmed || ic2.fastConfirmed)
                    };
                } else {
                    b2 = findFudai(false, 0, ic2);
                }
            } else if (pinkNear(b.x, b.y)) {
                b2 = b;
            } else {
                b2 = findFudai(false, 0);
            }
            if (!b2) continue;
            if (!stillInRoom(room, "进房等袋")) {
                markNeedRevisit(room, "等袋时位置被挪走");
                return null;
            }
            return b2;
        }
        if (isLoadingScreen()) { pauseSleepManual(700); continue; }
        pauseSleepManual(180);
    }
    // 【v9】等满一整个窗口都没袋，很可能主播已经下播了。
    //   实现在 confirmRoomClosed 里：读得到店名就立刻返回（正常房间只花一次 readTitle），
    //   只有「读不到店名 + 连续两次看到下播文案」才认。
    //   为什么必须在这里做：不摘掉的话，这间「永远没袋」的房会被 pickRescanRoom /
    //   pickTimeGapRoom 反复捞出来派过去，就是用户看到的「滑来滑去没意义」。
    if (waitMs >= 12000) {
        if (isEndedPageFast()) {
            let nmL = readEndedName();
            if (nmL && !sameShop(nmL, room.name)) {
                log("⚠ 下播页上的店名是「" + shortName(nmL) + "」，不是「" + shortName(room.name) +
                    "」→ 不删本房，回关注列表");
            }
            escapeEndedPage(room, "");
            return null;
        }
        let ck = confirmRoomClosed();
        if (ck) { markRoomClosed(room, ck); return null; }
    }
    return null;
}

/**
 * 【v13】「验」专用的快速等袋：只跑像素图标，最多 verifyBagWaitMs（默认 1.5 秒）。
 *
 * 为什么不用 waitBagInRoom：
 *   ① 那个函数最小也按 3.5 秒等，人按了按钮却要盯着看 5 秒；
 *   ② 它会 ++visitCount、写 lastCheckedAt —— 手动点一下就把调度统计污染成「刚看过这间」，
 *      影响 pickRescanRoom / pickStalestRoom 的判断；
 *   ③ 它每轮都跑 findFudai 的完整链（节点 → 图标 → 两段 2.4× OCR → 全带 OCR），一轮约 800ms。
 * 这里只做 findBagIcon（60~100ms）+ 400ms 间隔。命中就直接开窗 —— ensurePopupOpen 只要 x/y，
 * 文字交给弹窗里的「XX:XX 后开奖」。读不到就返回 null，由调用方提示人再点一次，
 * 不写任何「没袋」状态（不进 bagState、不动 noneUntil）。
 */
function waitBagFast() {
    let max = cfgNum("verifyBagWaitMs", 1500, 800, 4000);
    let start = Date.now();
    while (Date.now() - start < max) {
        if (manualPending()) return null;
        monthPayGuard(1500);
        let ic = findBagIcon(0);
        if (ic) return ic;
        pauseSleep(400);
    }
    return null;
}

// 【v30】保留空壳以防外部引用，但绝不凭左上角胶囊小字置 isJoined=true
function syncJoinedFromPill(room) { return; }

// -------------------- 结果弹窗 --------------------

/**
 * 【v24】关掉结果弹窗并记一行耗时。
 * 为什么记：关窗到底几秒，只有日志说了算。每次开奖一行，不吵；
 * 超过 3 秒就该回来看「是识别慢（OCR）还是点击慢（偏移没命中）」。
 */
function finishResultPopup(room, hint, t0) {
    let ok = closeResultPopup(true, hint);
    let sec = (Date.now() - t0) / 1000;
    log("⚡ [" + room.name + "] 结果判定+关闭 " + sec.toFixed(1) + " 秒" + (ok ? "" : "（没关掉）"));
    return ok;
}

function handleResult(room, force) {
    if (!room) return "NONE";
    let tH = Date.now();
    let now = tH;
    if (!force) {
        if (room.endAt <= 0) return "NONE";
        // 【v36】延长逾期弹窗容忍至 +90 秒，防止刚超过 30 秒还挂着「我知道了」结果弹窗时被 handleResult 放过不关
        if (now > room.endAt + 90000) return "NONE";
    }

    // 【v24 安全阀】「提前看」只在 endAt-15 秒之后才放开；更早的时候如果报名弹窗开着，
    //   一律不进 OCR —— 福袋弹窗里也常写「券 / 红包 / 恭喜获得」，会被下面判成
    //   「中的是券」直接关掉，等于把自己刚打开的报名弹窗关了，报名就白点了。
    if (!force && now < room.endAt - 15000) {
        try { if (textContains("一键发表评论").findOne(25)) return "NONE"; } catch (e) { }
    }

    // 节点：我知道了（距离开奖还远时用非阻塞 findOnce，避免每轮干等 80ms）
    let knowNode = null;
    try {
        if (!force && now < room.endAt - 15000) {
            knowNode = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.85)).findOnce();
            if (!knowNode) knowNode = descContains("我知道了").findOnce();
        } else {
            knowNode = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.85)).findOne(40);
            if (!knowNode) knowNode = descContains("我知道了").findOne(40);
        }
    } catch (e) { }

    // 【v24】便宜闸门：结果弹窗（未中奖 / 中券 / 中奖）底部都有一个粉红大按钮，
    //   发现它或者发现「我知道了」节点，才值得花 1.5~2.5 秒跑整屏 OCR。
    //   两个都没有 → 直接 NONE，把锁房轮询从 2.5 秒一轮压到 0.3 秒一轮。
    //   兜底：连续 6 轮都没放行（≈2 秒）就强制 OCR 一次，防「按钮不是粉色」的弹窗被永远跳过。
    let pinkRow = findPinkButton();
    if (!force && !knowNode && !pinkRow) {
        // 兜底只在「开奖窗口内」做（endAt 前 15 秒起）。离得还远的时候每轮都补一次 OCR
        // 纯属浪费 —— 主循环也会调 handleResult，那会被这条兜底拖成 2 秒一轮。
        if (now < room.endAt - 15000) return "NONE";
        room.gateSkip = (room.gateSkip || 0) + 1;
        if (room.gateSkip < 6) return "NONE";
    }
    let inDrawWindow = !!(force || knowNode || (room.endAt > 0 && now >= room.endAt - 15000));
    if (!inDrawWindow && pinkRow && isPinkCheckSuppressed(pinkRow, false)) {
        return "NONE";
    }
    room.gateSkip = 0;
    if (inDrawWindow) act("draw", "开奖判定中", 0);

    let items = ocrRegion(0, Math.floor(H * C.resultTop), W, Math.floor(H * C.resultH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    full = full.split(" ").join("");

    // 【v24】关闭锚点：先看 OCR 里有没有「领取并使用/我知道了」这类按钮文字，
    //   没读到就直接用闸门里找到的粉色按钮行 —— 省掉关窗时再扫一遍。
    let hintFast = buildCloseHint(items);
    if (!hintFast && pinkRow) hintFast = { btnX: pinkRow.x, btnY: pinkRow.y, btnText: "" };

    // 领奖入口（强特征，不会出现在弹幕/券弹窗里）
    let winStrong = (full.indexOf("填写地址") !== -1 || full.indexOf("收货地址") !== -1 || full.indexOf("去填写") !== -1);

    // 中的如果是券/红包而不是实物鱼竿：快速关掉，不记中奖
    // 【v4】券弹窗的按钮文字可能是「领取并使用」，一并算券，走关闭专用的路径
    let hasCongrats = (full.indexOf("恭喜") !== -1 || full.indexOf("获得") !== -1 || full.indexOf("中奖") !== -1);
    let couponWin = !winStrong && (full.indexOf("券") !== -1 || full.indexOf("红包") !== -1 ||
        full.indexOf("满减") !== -1 || full.indexOf("领取并使用") !== -1) &&
        (hasCongrats || full.indexOf("去使用") !== -1 || full.indexOf("领取并使用") !== -1);

    // 【v23】直播间时间 bug：弹窗写着「开奖结束」，但脚本记录的开奖时间还在 30 秒以后。
    //   实拍（用户 11-24 截图）：胶囊显示还有 4 分钟、点开弹窗只有 1 分钟；到点后再点开，
    //   弹窗永远「00:00 + 开奖结束」，左上角福袋还在、还写着「还有 1 分钟」。
    //   这时绝不能按「未中奖」处理（会把好袋当开过的袋清掉），也不能死等到 endAt。
    //   识别出来先离开，120 秒后回来重查 —— 见 markTimeBug。
    if (full.indexOf("开奖结束") !== -1 && room.endAt > now + 30000) {
        markTimeBug(room, "弹窗已「开奖结束」，但记录的开奖时间还有 " +
            Math.round((room.endAt - now) / 1000) + " 秒");
        return "TIMEBUG";
    }

    if (couponWin) {
        resetPinkFalseGuard();
        if (!inDrawWindow) act("draw", "开奖判定中", 0);
        log("[" + room.name + "] 本轮中的是券/红包，不计入中奖，快速关闭换房");
        // 【v23】复用这次 OCR 拿到的按钮坐标，走 1~3 秒的快速关窗
        finishResultPopup(room, hintFast, tH);
        return "COUPON";
    }
    // 弱特征必须和中奖语境同现，避免把「优惠券：立即领取」当成中奖
    let winWeak = (full.indexOf("立即领取") !== -1) &&
        (full.indexOf("中奖") !== -1 || full.indexOf("恭喜") !== -1 || full.indexOf("福袋") !== -1);
    let isWin = winStrong || winWeak;
    let isLose = (full.indexOf("未中奖") !== -1 || full.indexOf("好运在路上") !== -1 ||
        full.indexOf("没有中奖") !== -1 || full.indexOf("谢谢参与") !== -1 ||
        full.indexOf("等1人抽中") !== -1 || full.indexOf("差一点") !== -1);

    if (!isWin && !isLose && !knowNode) {
        // 注意：这里绝不能再“顺手关券弹窗”——弹幕里出现“领券”会被误判成券弹窗，
        // 然后去点下方那片区域，反而点到弹幕上弹出菜单。开奖窗口内只认强特征。
        if (!inDrawWindow && pinkRow) recordFalsePinkCheck(room, pinkRow);
        return "NONE";
    }
    resetPinkFalseGuard();
    if (!inDrawWindow) act("draw", "开奖判定中", 0);

    if (isWin) {
        if (!room.bagKey) room.bagKey = room.key + "#" + Math.round((room.endAt || Date.now()) / 1000);
        if (room.winBagKey !== room.bagKey) {
            room.winBagKey = room.bagKey;
            let n = (parseInt(storage.get("winCount", 0), 10) || 0) + 1;
            storage.put("winCount", n);
            refreshStatUI();
            log("🎉🎉 中奖! [" + room.name + "] 累计 " + n + " 次。已截图，请 24 小时内到抖音「消息」里领取");
            try {
                let sc = captureScreen();
                if (sc) {
                    files.ensureDir("/sdcard/DeepSeekFudai/shots/");
                    images.save(sc, "/sdcard/DeepSeekFudai/shots/win_" + shortName(room.name) + "_" + Date.now() + ".png");
                    sc.recycle();
                }
            } catch (e) { }
            try { device.vibrate(2500); } catch (e) { }
        }
        finishResultPopup(room, hintFast, tH);
        return "WIN";
    }

    log("[" + room.name + "] 本袋未中奖 / 结果已确认");
    // 【v23】同样复用这次 OCR 的按钮坐标，1~3 秒关掉（旧版这里要 6~10 秒）
    finishResultPopup(room, hintFast, tH);
    return "LOSE";
}

// 【v4】券弹窗关闭点的候选序列，全部在 0.79H 以下（「领取并使用」在 0.766H，绝不碰）
function couponCloseCandidates() {
    let out = [];
    // 先用 OCR 定位按钮，再点它正下方（实测「领取并使用」中心 → X 中心 ≈ 0.055H）。
    // 这一带是「深色圆盘 + 白 X」，四周本来就被弹窗压暗，纯像素找圆盘不可靠，
    // 所以只保留「OCR 锚点 + 实测固定坐标 + 每次点击回读验证」这三重保险。
    try {
        let items = ocrRegion(0, Math.floor(H * 0.62), W, Math.floor(H * 0.28), 1.0);
        for (let i = 0; i < items.length; i++) {
            let t = items[i].text || "";
            if (t.indexOf("领取并使用") !== -1 || t.indexOf("立即使用") !== -1 ||
                t.indexOf("去使用") !== -1 || t.indexOf("开心收下") !== -1) {
                out.push({
                    x: items[i].x,
                    y: Math.min(Math.floor(H * 0.885), items[i].y + Math.floor(H * 0.055))
                });
                break;
            }
        }
    } catch (e) { }
    // 实测兜底坐标（券弹窗固定在 (0.50W, 0.819H)，白 X 中心实测 539,1573）
    out.push({ x: Math.floor(W * 0.500), y: Math.floor(H * 0.819) });
    out.push({ x: Math.floor(W * 0.480), y: Math.floor(H * 0.835) });
    out.push({ x: Math.floor(W * 0.520), y: Math.floor(H * 0.835) });
    return out;
}

// 弹窗还在不在屏幕上（先用节点速判，再 OCR 兜底）
// loose=true 时把“券/红包类结果弹窗”也算进来（只有确实知道刚弹了券才这么用）
function popupStillOpen(loose) {
    try {
        if (textContains("一键发表评论").boundsInside(0, Math.floor(H * 0.4), W, H).findOne(30)) return true;
        if (textContains("我知道了").boundsInside(0, Math.floor(H * 0.2), W, Math.floor(H * 0.86)).findOne(30)) return true;
        if (textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, Math.floor(H * 0.96)).findOne(22)) return true;
        if (textContains("请勿离开直播间").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(22)) return true;
        if (textContains("超级福袋").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(22)) return true;
        if (textContains("开奖结束").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(22)) return true;
        if (textContains("本场已结束").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(22)) return true;
    } catch (e) { }
    let items = ocrRegion(0, Math.floor(H * C.popupTop), W, Math.floor(H * C.popupH), 1.0);
    let full = "";
    for (let i = 0; i < items.length; i++) full += items[i].text + " ";
    full = full.replace(/[\s\u00a0\u3000]+/g, "");
    let liveMarkers = hasLiveRoomMarkersInText(full);
    let strongModalKws = ["超级福袋", "福袋奖品", "一键发表评论", "等1人抽中", "未中奖", "好运在路上",
        "请勿离开直播间", "开奖结束", "本场已结束", "查看全部名单",
        "填写地址", "收货地址", "领取并使用", "开心收下", "开心领取",
        // 【v17】「抖音月付」半屏弹窗
        "抖音月付", "领月付", "月付额度", "月付新客", "月付立减", "信用付款"];
    for (let i = 0; i < strongModalKws.length; i++) {
        if (full.indexOf(strongModalKws[i]) !== -1) return true;
    }
    let liveAmbiguousKws = ["后开奖", "我知道了", "任务已完成", "等待开奖", "已开奖",
        "立即使用", "去使用", "恭喜获得", "恭喜领取", "立即领取"];
    if (!liveMarkers) {
        for (let i = 0; i < liveAmbiguousKws.length; i++) {
            if (full.indexOf(liveAmbiguousKws[i]) !== -1) return true;
        }
    }
    if (loose && !liveMarkers) {
        let hasCoupon = (full.indexOf("券") !== -1 || full.indexOf("红包") !== -1 ||
            full.indexOf("满减") !== -1 || full.indexOf("优惠") !== -1 || full.indexOf("领取并使用") !== -1);
        let hasAction = (full.indexOf("恭喜") !== -1 || full.indexOf("去使用") !== -1 ||
            full.indexOf("开心收下") !== -1 || full.indexOf("立即使用") !== -1 ||
            full.indexOf("领取并使用") !== -1 || full.indexOf("查看全部名单") !== -1);
        if (hasCoupon && hasAction) return true;
    }
    return false;
}

/**
 * 【v17】「这一屏到底是不是直播间」的锚点检查。
 *
 * 为什么必须要有：脚本一旦点开「店铺主页 / 商品详情 / 活动页」，
 *   readTitle 仍然读得到同一个店名（浮层顶部就是店卡），sameShop 判定通过，
 *   于是它以为自己还在那间房，继续在浮层里点「福袋」的位置 ——
 *   实机就点到了月付入口，弹出半屏月付；而月付又认不出来，整局就卡在浮层里。
 *
 * 直播间的「说点什么…」输入框和右下角「点赞」是最稳的两个锚点，
 * 店铺页 / 商品页 / 活动页都没有。
 * 命不中时只算「可疑」，要连续几次才按返回 —— 宁可晚一点退，也别在直播间里误按 back
 * （back 在直播间会把整间房退掉）。
 */
function liveRoomUiHit() {
    if (detectProductOverlay(false)) return false;
    try {
        if (textContains("说点什么").findOnce() || descContains("说点什么").findOnce()) {
            lastLiveUiHitAt = Date.now();
            return true;
        }
        if (descContains("点赞").findOnce() || textContains("点赞").findOnce()) {
            lastLiveUiHitAt = Date.now();
            return true;
        }
        if (textContains("聊两句").findOnce() || descContains("礼物").findOnce() || descContains("购物车").findOnce()) {
            lastLiveUiHitAt = Date.now();
            return true;
        }
    } catch (e) { }
    // 【v29 优化】无障碍查不到时先看左上角是否挂着福袋图标（像素 60ms，商店/商品详情浮层绝无粉袋）
    try {
        if (findBagIcon(0)) {
            lastLiveUiHitAt = Date.now();
            return true;
        }
    } catch (e) { }
    // 节点查不到（部分版本输入框是自绘/WebView）→ 看一眼最底部那条输入栏。
    // 直播间写「说点什么…」，店铺页/商品页那里是「加入购物车 / 立即购买 / 进店+客服 / 找同款」，一眼能分开。
    try {
        let items = ocrRegion(0, Math.floor(H * 0.885), W, Math.floor(H * 0.085), 1.0);
        let sawBuy = false, sawShop = false, sawCs = false;
        for (let i = 0; i < items.length; i++) {
            let t = items[i].text || "";
            if (t.indexOf("说点什么") !== -1 || t.indexOf("聊两句") !== -1) {
                lastLiveUiHitAt = Date.now();
                return true;
            }
            if (t.indexOf("加入购物车") !== -1 || t.indexOf("立即购买") !== -1 ||
                t.indexOf("找同款") !== -1 || t.indexOf("直播间同价") !== -1) sawBuy = true;
            if (t.indexOf("进店") !== -1) sawShop = true;
            if (t.indexOf("客服") !== -1) sawCs = true;
        }
        if (sawShop && sawCs) sawBuy = true;
        // 顶部能读到明确的店名且底部不是商品详情/购物车栏，也放行，防弹幕挡字误按 back
        if (!sawBuy && !feedUiHit(false) && !isLiveList() && (_inTitleCheck ? !isEndedPageFast() : readTitle())) {
            lastLiveUiHitAt = Date.now();
            return true;
        }
    } catch (e) { }
    return false;
}

// 【v34】零 OCR 无障碍节点推荐/关注流快判（供 travelToFast 与 feedUiHit 共用）
function feedUiNodeFast() {
    let hit = false, why = "", top = "";
    try {
        let rwKws = ["点赞", "评论", "收藏", "分享"];
        let rhNode = 0;
        let rx1 = Math.floor(W * 0.78), ry1 = Math.floor(H * 0.35), ry2 = Math.floor(H * 0.87);
        for (let k = 0; k < rwKws.length; k++) {
            if (descContains(rwKws[k]).boundsInside(rx1, ry1, W, ry2).findOnce()) rhNode++;
        }
        if (rhNode >= 2) {
            hit = true;
            why = "右侧互动节点×" + rhNode;
        }
    } catch (e) { }
    let tabs = ["推荐", "关注", "朋友", "商城", "同城", "精选", "团购", "直播"];
    if (!hit) {
        try {
            let topNodes = className("android.widget.TextView")
                .boundsInside(0, Math.floor(H * 0.020), W, Math.floor(H * 0.110)).find();
            if (topNodes && topNodes.length) {
                let tnStr = "";
                let tabHits = {};
                for (let i = 0; i < topNodes.length; i++) {
                    let nt = "", nd = "";
                    try { nt = String(topNodes[i].text() || "").replace(/\s+/g, ""); } catch (e2) { }
                    try { nd = String(topNodes[i].desc() || "").replace(/\s+/g, ""); } catch (e3) { }
                    tnStr += nt + nd;
                    if (nt && nt.length <= 4) {
                        for (let k = 0; k < tabs.length; k++) {
                            if (nt === tabs[k]) tabHits[tabs[k]] = true;
                        }
                    }
                }
                if (tnStr && tnStr.indexOf("旗舰") === -1 && tnStr.indexOf("官方") === -1 &&
                    tnStr.indexOf("专卖") === -1 && tnStr.indexOf("直播间") === -1 &&
                    tnStr.indexOf("小时榜") === -1) {
                    let tn = Object.keys(tabHits).length;
                    if (tn < 2) {
                        // 兼容少量把多个 tab 拼在同一文本里的布局，但不把房名里的「直播」当 tab
                        let tnSub = 0;
                        let feedTabOnly = ["推荐", "关注", "朋友", "商城", "同城", "精选", "团购"];
                        for (let k = 0; k < feedTabOnly.length; k++) if (tnStr.indexOf(feedTabOnly[k]) !== -1) tnSub++;
                        if (tabHits["直播"]) tnSub++;
                        tn = tnSub;
                    }
                    if (tn >= 2) {
                        hit = true;
                        why = "tab节点×" + tn;
                        top = tnStr;
                    }
                }
            }
        } catch (e) { }
    }
    return { hit: hit, why: why, top: top };
}

let lastFeedCheckAt = 0, lastFeedHit = false;
function feedUiHit(force) {
    let now = Date.now();
    if (!force && now - lastFeedCheckAt < 3000) return lastFeedHit;
    lastFeedCheckAt = now;

    let nf = feedUiNodeFast();
    let hit = nf.hit;
    let why = nf.why;
    let top = nf.top;
    // 【合】非强校验时，一旦看见底部直播输入栏「说点什么」且未命中推荐流节点，零 OCR 秒判在直播间内
    if (!hit && !force && hasLiveInputQuick()) {
        lastFeedHit = false;
        return false;
    }
    let tabs = ["推荐", "关注", "朋友", "商城", "同城", "精选", "团购", "直播"];

    // ③ 顶部 tab 带 OCR 兜底
    if (!hit) {
        try {
            let items = ocrRegion(0, Math.floor(H * C.feedTabT), W, Math.floor(H * C.feedTabH), 1.0);
            for (let i = 0; i < items.length; i++) top += (items[i].text || "");
        } catch (e) { }
        if (top.indexOf("旗舰") === -1 && top.indexOf("官方") === -1 && top.indexOf("专卖") === -1 &&
            top.indexOf("店") === -1 && top.indexOf("直播间") === -1 && top.indexOf("钓具") === -1 && top.indexOf("渔具") === -1) {
            let n = 0;
            for (let i = 0; i < tabs.length; i++) if (top.indexOf(tabs[i]) !== -1) n++;
            if (n >= 2) { hit = true; why = "tabOCR×" + n; }
        }
    }

    // ④ 右侧竖排互动栏 OCR 兜底
    if (!hit) {
        let rail = "";
        try {
            let items2 = ocrRegion(Math.floor(W * C.feedRailL), Math.floor(H * C.feedRailT),
                Math.floor(W * C.feedRailW), Math.floor(H * C.feedRailH), 1.0);
            for (let i = 0; i < items2.length; i++) rail += (items2[i].text || "");
        } catch (e) { }
        let rw = ["分享", "收藏", "评论", "点赞"];
        let rh = 0;
        for (let k = 0; k < rw.length; k++) if (rail.indexOf(rw[k]) !== -1) rh++;
        if (rh >= 2) {
            hit = true;
            why = "右侧互动OCR×" + rh;
        }
    }

    if (hit !== lastFeedHit) {
        if (hit) log("[位置] 识别到推荐/关注流（" + why + "）：「" + top.slice(0, 14) + "」");
        else log("[位置] 已离开推荐/关注流");
    }
    lastFeedHit = hit;
    return hit;
}

function tapFollowTab() {
    try {
        let sib = ["推荐", "朋友", "商城", "同城", "精选", "团购", "直播", "关注"];
        let topNodes = className("android.widget.TextView")
            .boundsInside(0, Math.floor(H * 0.020), W, Math.floor(H * 0.110)).find();
        if (topNodes && topNodes.length) {
            let tnAll = "";
            let followNode = null;
            for (let i = 0; i < topNodes.length; i++) {
                let nt = "";
                try { nt = topNodes[i].text() || ""; } catch (e2) { continue; }
                tnAll += nt;
                if (nt === "关注" && !followNode) followNode = topNodes[i];
            }
            let sn = 0;
            for (let k = 0; k < sib.length; k++) if (tnAll.indexOf(sib[k]) !== -1) sn++;
            if (followNode && sn >= 2 && tnAll.indexOf("旗舰") === -1 && tnAll.indexOf("官方") === -1) {
                let b = followNode.bounds();
                log("[自救] 节点点顶部「关注」标签回关注页");
                safeClick(b.centerX(), b.centerY(), 6, true);
                lastBackNavAt = Date.now();
                lastFeedCheckAt = 0;
                return true;
            }
        }
        let items = ocrRegion(0, Math.floor(H * C.feedTabT), W, Math.floor(H * C.feedTabH), 1.0);
        let all = "";
        for (let i = 0; i < items.length; i++) all += (items[i].text || "");
        let sibHit = 0;
        for (let k = 0; k < sib.length; k++) if (all.indexOf(sib[k]) !== -1) sibHit++;
        if (sibHit >= 2 && all.indexOf("旗舰") === -1 && all.indexOf("官方") === -1) {
            for (let i = 0; i < items.length; i++) {
                let t = items[i].text || "";
                if (t.indexOf("关注") === -1) continue;
                if (t.indexOf("已关注") !== -1 || t.indexOf("关注了") !== -1) continue;
                if (t.length > 5) continue;
                if (items[i].x <= 0 || items[i].y <= 0) continue;
                log("[自救] 点顶部的「" + t.slice(0, 6) + "」标签（x=" + Math.round(items[i].x / W * 100) +
                    "% y=" + Math.round(items[i].y / H * 100) + "%）回关注页");
                safeClick(items[i].x, items[i].y, 6, true);
                lastBackNavAt = Date.now();   // 【v29】刚切过关注 tab，4.5 秒内禁止 back
                lastFeedCheckAt = 0;
                return true;
            }
        }
    } catch (e) { }
    return false;
}

function tapLiveTab() {
    try {
        let sib = ["关注", "推荐", "朋友", "商城", "同城", "精选", "团购", "直播"];
        let topNodes = className("android.widget.TextView")
            .boundsInside(0, Math.floor(H * 0.020), W, Math.floor(H * 0.110)).find();
        if (topNodes && topNodes.length) {
            let tnAll = "";
            let liveNode = null;
            for (let i = 0; i < topNodes.length; i++) {
                let nt = "";
                try { nt = topNodes[i].text() || ""; } catch (e2) { continue; }
                tnAll += nt;
                if (nt === "直播" && !liveNode) liveNode = topNodes[i];
            }
            let sn = 0;
            for (let k = 0; k < sib.length; k++) if (tnAll.indexOf(sib[k]) !== -1) sn++;
            if (liveNode && sn >= 2 && tnAll.indexOf("旗舰") === -1 && tnAll.indexOf("官方") === -1) {
                let b = liveNode.bounds();
                log("[自救] 节点点顶部「直播」标签进直播列表");
                safeClick(b.centerX(), b.centerY(), 6, true);
                lastBackNavAt = Date.now();
                lastFeedCheckAt = 0;
                return true;
            }
        }
        let items = ocrRegion(0, Math.floor(H * C.feedTabT), W, Math.floor(H * C.feedTabH), 1.0);
        let all = "";
        for (let i = 0; i < items.length; i++) all += (items[i].text || "");
        if (all.indexOf("旗舰") !== -1 || all.indexOf("官方") !== -1 || all.indexOf("店") !== -1) return false;
        let sibHit = 0;
        for (let k = 0; k < sib.length; k++) if (all.indexOf(sib[k]) !== -1) sibHit++;
        if (sibHit >= 2) {
            for (let i = 0; i < items.length; i++) {
                let t = String(items[i].text || "");
                if (t.indexOf("直播") === -1) continue;
                if (t.indexOf("正在直播") !== -1) continue;
                if (t.length > 5) continue;
                if (items[i].x <= 0 || items[i].y <= 0) continue;
                log("[自救] 点顶部的「" + t.slice(0, 6) + "」标签（x=" +
                    Math.round(items[i].x / W * 100) + "% y=" + Math.round(items[i].y / H * 100) + "%）进直播列表");
                safeClick(items[i].x, items[i].y, 6, true);
                lastBackNavAt = Date.now();
                lastFeedCheckAt = 0;
                return true;
            }
        }
    } catch (e) { }
    return false;
}

// 【v29 新增】关注页常驻横条进入「正在直播」列表：先点顶部「直播」tab，再点关注页「直播中 / 更多 / 正在直播」横条
function tapLiveEntry() {
    if (tapLiveTab()) return true;
    try {
        let kws = ["正在直播", "更多直播", "直播中", "全部直播"];
        for (let i = 0; i < kws.length; i++) {
            let n = textContains(kws[i]).boundsInside(0, Math.floor(H * 0.08), W, Math.floor(H * 0.28)).findOnce();
            if (!n) n = descContains(kws[i]).boundsInside(0, Math.floor(H * 0.08), W, Math.floor(H * 0.28)).findOnce();
            if (n) {
                let b = n.bounds();
                log("[自救] 关注页点「" + kws[i] + "」节点进入直播列表");
                safeClick(b.centerX(), b.centerY(), 6, true);
                lastBackNavAt = Date.now();
                lastFeedCheckAt = 0;
                return true;
            }
        }
        let items = ocrRegion(0, Math.floor(H * 0.08), W, Math.floor(H * 0.20), 1.0);
        for (let i = 0; i < items.length; i++) {
            let t = String(items[i].text || "");
            if (t.indexOf("已结束") !== -1) continue;
            if (t.indexOf("正在直播") !== -1 || t.indexOf("更多直播") !== -1 ||
                t.indexOf("直播中") !== -1 || t.indexOf("人正在直播") !== -1) {
                log("[自救] 关注页点「" + t.slice(0, 8) + "」进直播列表");
                safeClick(items[i].x, items[i].y, 6, true);
                lastBackNavAt = Date.now();
                lastFeedCheckAt = 0;
                return true;
            }
        }
    } catch (e) { }
    return false;
}

function hasMainBottomMeTab(allowOcr) {
    try {
        let y1 = Math.floor(H * 0.90);
        let me = text("我").boundsInside(Math.floor(W * 0.76), y1, W, H).findOnce() ||
            desc("我").boundsInside(Math.floor(W * 0.76), y1, W, H).findOnce();
        let home = text("首页").boundsInside(0, y1, Math.floor(W * 0.35), H).findOnce() ||
            desc("首页").boundsInside(0, y1, Math.floor(W * 0.35), H).findOnce() ||
            text("消息").boundsInside(Math.floor(W * 0.55), y1, Math.floor(W * 0.85), H).findOnce() ||
            desc("消息").boundsInside(Math.floor(W * 0.55), y1, Math.floor(W * 0.85), H).findOnce();
        if (me && home) return true;
    } catch (e) { }
    if (!allowOcr) return false;
    try {
        let items = ocrRegion(0, Math.floor(H * 0.92), W, Math.floor(H * 0.08), 1.0);
        let hasMeRight = false, hasBarLeft = false;
        for (let i = 0; i < items.length; i++) {
            let t = String(items[i].text || "");
            if (t === "我" && items[i].x >= W * 0.78) hasMeRight = true;
            if (t.indexOf("首页") !== -1 || t.indexOf("消息") !== -1 || t.indexOf("朋友") !== -1) hasBarLeft = true;
        }
        if (hasMeRight && hasBarLeft) return true;
    } catch (e) { }
    return false;
}

function isProfilePage(allowOcr) {
    try {
        if (textContains("编辑主页").boundsInside(0, Math.floor(H * 0.25), W, Math.floor(H * 0.55)).findOnce()) return true;
        if (textContains("抖音号").boundsInside(0, Math.floor(H * 0.14), W, Math.floor(H * 0.35)).findOnce()) return true;
        let hasF = text("粉丝").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.46)).findOnce();
        let hasG = text("关注").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.46)).findOnce();
        if (hasF && hasG) return true;
    } catch (e) { }
    if (!allowOcr) return false;
    try {
        let items = ocrRegion(0, Math.floor(H * 0.20), W, Math.floor(H * 0.38), 1.0);
        let full = "";
        for (let i = 0; i < items.length; i++) full += (items[i].text || "") + " ";
        if (full.indexOf("编辑主页") !== -1 || full.indexOf("抖音号") !== -1) return true;
        if (full.indexOf("获赞") !== -1 && full.indexOf("关注") !== -1 && full.indexOf("粉丝") !== -1) return true;
        if (full.indexOf("我的订单") !== -1 && full.indexOf("观看历史") !== -1) return true;
    } catch (e) { }
    return false;
}

function isFollowListPage(allowOcr) {
    try {
        if (textContains("搜索用户备注").boundsInside(0, Math.floor(H * 0.08), W, Math.floor(H * 0.25)).findOnce()) return true;
        if (textContains("我的关注").boundsInside(0, Math.floor(H * 0.40), W, Math.floor(H * 0.65)).findOnce()) return true;
        let hasUg = textContains("有更新").boundsInside(0, Math.floor(H * 0.18), Math.floor(W * 0.45), Math.floor(H * 0.36)).findOnce();
        let hasZb = textContains("直播中").boundsInside(Math.floor(W * 0.18), Math.floor(H * 0.18), Math.floor(W * 0.65), Math.floor(H * 0.36)).findOnce();
        if (hasUg && hasZb) return true;
    } catch (e) { }
    if (!allowOcr) return false;
    try {
        let items = ocrRegion(0, Math.floor(H * 0.03), W, Math.floor(H * 0.50), 1.0);
        let full = "";
        for (let i = 0; i < items.length; i++) full += (items[i].text || "") + " ";
        if (full.indexOf("搜索用户备注") !== -1 || full.indexOf("我的关注") !== -1) return true;
        if (full.indexOf("互关") !== -1 && full.indexOf("粉丝指数") !== -1) return true;
        if (full.indexOf("有更新") !== -1 && full.indexOf("直播中") !== -1) return true;
    } catch (e) { }
    return false;
}

function tapBottomMeTab() {
    try {
        let y1 = Math.floor(H * 0.90);
        let me = text("我").boundsInside(Math.floor(W * 0.76), y1, W, H).findOnce() ||
            desc("我").boundsInside(Math.floor(W * 0.76), y1, W, H).findOnce();
        if (me) {
            let b = me.bounds();
            log("[自救] 节点点右下角「我」（x=" + Math.round(b.centerX() / W * 100) + "% y=" + Math.round(b.centerY() / H * 100) + "%）");
            safeClick(b.centerX(), b.centerY(), 6, true);
            lastBackNavAt = Date.now();
            return true;
        }
        let items = ocrRegion(Math.floor(W * 0.76), Math.floor(H * 0.91), Math.floor(W * 0.24), Math.floor(H * 0.09), 1.0);
        for (let i = 0; i < items.length; i++) {
            if (String(items[i].text || "") === "我") {
                log("[自救] OCR 点右下角「我」（x=" + Math.round(items[i].x / W * 100) + "% y=" + Math.round(items[i].y / H * 100) + "%）");
                safeClick(items[i].x, items[i].y, 6, true);
                lastBackNavAt = Date.now();
                return true;
            }
        }
        if (hasMainBottomMeTab(true) || feedUiHit(true)) {
            let fx = Math.floor(W * 0.90), fy = Math.floor(H * 0.965);
            log("[自救] 兜底点右下角「我」（x=90% y=96%）");
            safeClick(fx, fy, 6, true);
            lastBackNavAt = Date.now();
            return true;
        }
    } catch (e) { }
    return false;
}

function tapProfileFollowCount() {
    try {
        let nodes = className("android.widget.TextView")
            .boundsInside(Math.floor(W * 0.24), Math.floor(H * 0.28), Math.floor(W * 0.56), Math.floor(H * 0.45)).find();
        if (nodes && nodes.length) {
            for (let i = 0; i < nodes.length; i++) {
                let t = "";
                try { t = String(nodes[i].text() || "").trim(); } catch (e2) { continue; }
                if (t === "关注") {
                    let b = nodes[i].bounds();
                    let ty = Math.max(Math.floor(H * 0.31), b.centerY() - Math.floor(H * 0.012));
                    log("[自救] 个人页节点点「关注」数位置（x=" + Math.round(b.centerX() / W * 100) + "% y=" + Math.round(ty / H * 100) + "%）");
                    safeClick(b.centerX(), ty, 6, true);
                    lastBackNavAt = Date.now();
                    return true;
                }
            }
        }
        let items = ocrRegion(Math.floor(W * 0.24), Math.floor(H * 0.30), Math.floor(W * 0.32), Math.floor(H * 0.14), 1.0);
        for (let i = 0; i < items.length; i++) {
            let t = String(items[i].text || "");
            if (t === "关注") {
                let ty = Math.max(Math.floor(H * 0.31), items[i].y - Math.floor(H * 0.014));
                log("[自救] 个人页 OCR 点「关注」数位置（x=" + Math.round(items[i].x / W * 100) + "% y=" + Math.round(ty / H * 100) + "%）");
                safeClick(items[i].x, ty, 6, true);
                lastBackNavAt = Date.now();
                return true;
            }
        }
        if (isProfilePage(true)) {
            log("[自救] 个人页兜底点「关注」位置（x=39% y=37%）");
            safeClick(Math.floor(W * 0.395), Math.floor(H * 0.372), 6, true);
            lastBackNavAt = Date.now();
            return true;
        }
    } catch (e) { }
    return false;
}

function tapFollowLiveCard() {
    try {
        let n = textContains("直播中").boundsInside(Math.floor(W * 0.18), Math.floor(H * 0.17), Math.floor(W * 0.65), Math.floor(H * 0.37)).findOnce() ||
            descContains("直播中").boundsInside(Math.floor(W * 0.18), Math.floor(H * 0.17), Math.floor(W * 0.65), Math.floor(H * 0.37)).findOnce();
        if (n) {
            let b = n.bounds();
            let ty = Math.max(Math.floor(H * 0.22), b.centerY() - Math.floor(H * 0.010));
            log("[自救] 关注页节点点「直播中」（x=" + Math.round(b.centerX() / W * 100) + "% y=" + Math.round(ty / H * 100) + "%）");
            safeClick(b.centerX(), ty, 6, true);
            lastBackNavAt = Date.now();
            return true;
        }
        let items = ocrRegion(Math.floor(W * 0.15), Math.floor(H * 0.18), Math.floor(W * 0.52), Math.floor(H * 0.18), 1.0);
        let sawMiddleOther = false;
        for (let i = 0; i < items.length; i++) {
            let t = String(items[i].text || "");
            if (t.indexOf("直播中") !== -1) {
                let ty = Math.max(Math.floor(H * 0.22), items[i].y - Math.floor(H * 0.012));
                log("[自救] 关注页 OCR 点「" + t.slice(0, 8) + "」（x=" + Math.round(items[i].x / W * 100) + "% y=" + Math.round(ty / H * 100) + "%）");
                safeClick(items[i].x, ty, 6, true);
                lastBackNavAt = Date.now();
                return true;
            }
            if ((t.indexOf("有上新") !== -1 || t.indexOf("有更新") !== -1) && items[i].x >= W * 0.28 && items[i].x <= W * 0.50) {
                sawMiddleOther = true;
            }
        }
        if (isFollowListPage(true) && !sawMiddleOther) {
            log("[自救] 关注页兜底点「直播中」位（x=38% y=27%）");
            safeClick(Math.floor(W * 0.38), Math.floor(H * 0.275), 6, true);
            lastBackNavAt = Date.now();
            return true;
        }
    } catch (e) { }
    return false;
}

function _recoverViaMeToFollowLive() {
    for (let step = 0; step < 5; step++) {
        dropFrame();
        lastFeedCheckAt = 0;
        lastListChkAt = 0;
        if (isLiveList()) {
            log("[自救] 已进入图5「正在直播」关注列表");
            return true;
        }
        if (isFollowListPage(true)) {
            if (!tapFollowLiveCard()) {
                log("[自救] 关注页未发现「直播中」入口（可能当前无关注主播开播）");
                return false;
            }
            let t0 = Date.now();
            while (Date.now() - t0 < 1800) {
                pauseSleep(320);
                if (isLiveList()) {
                    log("[自救] 关注页点「直播中」→ 成功进入「正在直播」列表");
                    return true;
                }
            }
            continue;
        }
        if (isProfilePage(true)) {
            if (!tapProfileFollowCount()) return false;
            let t1 = Date.now();
            while (Date.now() - t1 < 1800) {
                pauseSleep(320);
                if (isFollowListPage(false) || isLiveList()) break;
            }
            continue;
        }
        if (feedUiHit(true) || hasMainBottomMeTab(true)) {
            if (!tapBottomMeTab()) return false;
            let t2 = Date.now();
            while (Date.now() - t2 < 1800) {
                pauseSleep(320);
                if (isProfilePage(false) || isFollowListPage(false) || isLiveList()) break;
            }
            continue;
        }
        break;
    }
    return isLiveList();
}

function recoverToLiveList(reason) {
    let ok = _recoverToLiveListCore(reason);
    if (ok) noteScriptRoom(isLiveList() ? "" : (readTitleNodeOnly() || curName));
    return ok;
}

function _recoverToLiveListCore(reason) {
    log("[自救] 触发：" + (reason || "") + " → 经 我→关注→直播中 回正在直播列表（全程不点右上角 X）");
    lastFeedCheckAt = 0;
    lastListChkAt = 0;
    if (isLiveList()) { log("[自救] 已经在「正在直播」列表"); return true; }

    let onKnownMainOrSub = !!(isFollowListPage(false) || isProfilePage(false) || feedUiHit(true) || hasMainBottomMeTab(true));
    if (!onKnownMainOrSub) {
        let t0 = readTitle();
        if (t0 && liveRoomUiHit()) {
            log("[自救] 其实还在直播间：" + shortName(t0) + " → 不按返回");
            return true;
        }
        try {
            if (popupStillOpen(true) || isFudaiPopupOpenFast() || isMonthPayPopup(false)) {
                closePopupSmart(true);
                pauseSleep(450);
                if (isLiveList()) { log("[自救] 关掉弹窗后就在「正在直播」列表"); return true; }
            }
        } catch (e) { }
    } else if (monthPayNodeHit()) {
        monthPayGuard(0);
    }

    if (_recoverViaMeToFollowLive()) return true;

    if (Date.now() - lastBackNavAt < 4500) {
        log("[自救] 4.5 秒内已返回或切过页 → 禁止连续返回，等待下轮刷新");
        return false;
    }
    lastBackNavAt = Date.now();
    try { back(); } catch (e) { }
    pauseSleep(1100);
    lastFeedCheckAt = 0;
    lastListChkAt = 0;
    if (!isDouyinForeground()) {
        log("[自救] 返回键把抖音退到后台了 → 停止自救（等切回抖音）");
        return false;
    }
    if (isLiveList()) { log("[自救] 回到「正在直播」列表（返回键）"); return true; }
    if (!feedUiHit(true) && !isProfilePage(false) && !isFollowListPage(false) && !hasMainBottomMeTab(false)) {
        let tt = readTitle();
        if (tt && liveRoomUiHit()) { markNav(); log("[自救] 回到直播间：" + shortName(tt)); return true; }
    }
    if (_recoverViaMeToFollowLive()) return true;
    log("[自救] 经 我→关注→直播中 仍未进入直播列表 → 绝不连退两级，等待下轮重试");
    return false;
}

/**
 * 关弹窗：多个落点依次试，每点一次都回读验证，直到真的关上。
 * 顺序：我知道了节点 → X 文字 → 下方圆圈 X（券弹窗只能靠它） → 点空白 → 系统返回
 */
function closePopupSmart(aggressive, loose) {
    if (isMonthPayPopup(true) && closeMonthPayPopup()) return true;
    if (detectProductOverlay(true)) return escapeProductOverlay("closePopupSmart 发现商品页");
    if (dismissCommentActionMenuIfOpen()) return true;

    // 【安全】屏幕上根本没有弹窗时，绝不盲点底部（否则会点到弹幕、弹出“资料卡/喜欢”那个菜单）
    if (!popupStillOpen(loose)) return true;

    try {
        // 只在弹窗区域找，避免点到弹幕里的文字
        let n = textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(60);
        if (n) {
            let b = n.bounds();
            safeClick(b.centerX(), b.centerY(), 5, true);
            pauseSleep(450);
            if (!popupStillOpen(loose)) return true;
        }
    } catch (e) { }

    let items = ocrRegion(0, Math.floor(H * 0.18), W, Math.floor(H * 0.66), 1.0);
    let cls = classifyBlockingPopupText(items);
    let couponish = !!(cls.ok && (cls.kind === "RESULT" || cls.kind === "COUPON"));
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text || "";
        // 【v19 安全线】右上角那一带就是「关闭直播间」的 X。
        //   v4 只挡了 y<0.12H 且 x>0.85W 这一个点，可 OCR 的框有心跳抖动：
        //   同一颗 X，换个屏幕/加个状态栏就会落到 y≈0.13~0.16H，照样被点。
        //   现在把整个右上角块（y<0.17H 且 x>0.78W）全部跳过；裸「X / × / 关闭」
        //   在 y<0.20H 也一律不点 —— 弹窗自己的关闭键在 0.30H 以下，够得着。
        if (items[i].y < H * 0.17 && items[i].x > W * 0.78) continue;
        let isBareX = (t === "×" || t === "X" || t === "x" || t === "╳" ||
            t === "关闭" || t === "关闭弹窗");
        if (isBareX && items[i].y < H * 0.20) continue;
        if (t.indexOf("我知道了") !== -1 || t.indexOf("知道了") !== -1 ||
            isBareX || t.indexOf("关闭") !== -1) {
            safeClick(items[i].x, items[i].y, 5, true);
            pauseSleep(450);
            if (!popupStillOpen(loose)) return true;
        }
    }

    // 券/结果弹窗：点空白关不掉，只有底部那个「深色圆盘 + 白 X」能关。
    // 【v4 安全线】这一支所有落点都在 0.79H 以下、x 不超过 0.66W：
    //   0.766H 那排是「领取并使用」（点了会跳领券页）；
    //   右上角 (0.94W, 0.08H) 是关直播间的 X（点了整间房就没了）。
    //   只在确认是「券/未中奖」类弹窗时才走（普通福袋弹窗没有这个圆 X，
    //   盲点 0.82H 反而可能碰到任务行或直播间评论弹幕）。
    if (couponish) {
        let cs = couponCloseCandidates();
        for (let i = 0; i < cs.length; i++) {
            if (!popupStillOpen(loose)) return true;
            if (dismissCommentActionMenuIfOpen()) return true;
            let p = cs[i];
            if (p.y < H * 0.790 || p.y > H * 0.900) continue;
            if (p.x > W * 0.660) continue;
            safeClick(Math.floor(p.x), Math.floor(p.y), 5, true);
            pauseSleep(520);
            if (!popupStillOpen(loose)) return true;
        }
    }

    let blankYs = [0.262, 0.225, 0.190, 0.300];
    for (let bi = 0; bi < blankYs.length; bi++) {
        if (detectProductOverlay(false)) return escapeProductOverlay("closePopupSmart 点空白前见商品页");
        if (!popupStillOpen(loose)) return true;
        safeClick(Math.floor(W * 0.5), Math.floor(H * blankYs[bi]), 8, true);
        pauseSleep(380);
        if (detectProductOverlay(false)) return escapeProductOverlay("closePopupSmart 点空白后见商品页");
        if (!popupStillOpen(loose)) return true;
    }

    if (!isLiveList() && !feedUiHit(false) && popupStillOpen(loose) && (Date.now() - lastBackNavAt > 2500)) {
        log("⚠ 多处空白均未关掉残留弹窗，试系统返回键关闭弹窗层");
        lastBackNavAt = Date.now();
        try { back(); } catch (e) { }
        pauseSleep(650);
        if (!popupStillOpen(loose)) return true;
    }

    if (aggressive) {
        log("⚠ 弹窗仍没关掉（已试「我知道了」、多处空白与返回键）。保持原位，下一轮再试。");
    }
    let ok = !popupStillOpen(loose);
    return ok;
}

/**
 * 【v23】粉色大按钮探测：这类弹窗（未中奖 / 中了券）底部都有一个粉红渐变大按钮，
 * 宽约半个屏，y 实测 0.62H 上下。商品卡上的「去抢购」在 0.74H 以下，这里只扫到 0.71H，
 * 不会撞上它（撞上就会点到弹幕/商品卡，比慢一点危险得多）。
 *
 * 只采 6 列 × 约 28 行 ≈ 170 次取色，几十毫秒 —— 全屏 OCR 是 1.5~2.5 秒，差两个数量级。
 */
function findPinkButton() {
    let f = getFrame(250);
    if (!f) return null;
    if (_pinkBtnFrameCache.frameRef === f && _pinkBtnFrameCache.at === _frameAt && _frameAt > 0) {
        return _pinkBtnFrameCache.res;
    }
    let xs = [0.30, 0.38, 0.46, 0.54, 0.62, 0.70];
    let y1 = Math.floor(H * 0.540), y2 = Math.floor(H * 0.715);
    let step = Math.max(4, Math.floor(H * 0.006));
    let bestCnt = 0, topY = -1, botY = -1, bestY = -1;
    for (let y = y1; y <= y2; y += step) {
        let cnt = 0;
        for (let i = 0; i < xs.length; i++) {
            let c = 0;
            try { c = f.pixel(Math.floor(W * xs[i]), y); } catch (e) { continue; }
            let r = colors.red(c), g = colors.green(c), b = colors.blue(c);
            // 【v36 + 双12】兼容左半偏紫粉(b>r)、右半珊瑚粉(r>=b)与双12鲜红渐变按钮
            let isPink = (r > 175 && g < 170 && b > 95 && b < 240 && r >= b);
            let isLavPink = (r > 165 && g < 185 && b > 140 && b > r && (b - g) >= 35);
            let isCoralRed = (r >= 210 && g <= 92 && b <= 105 && (r - g) >= 145);
            if (isPink || isLavPink || isCoralRed) cnt++;
        }
        if (cnt >= 4) {
            if (topY < 0) topY = y;
            botY = y;
            if (cnt > bestCnt) { bestCnt = cnt; bestY = y; }
        }
    }
    let ans = null;
    if (bestY >= 0) {
        let cy = bestY;
        if (botY > topY && (botY - topY) < H * 0.13) cy = Math.floor((topY + botY) / 2);
        ans = { x: Math.floor(W * 0.5), y: cy, cnt: bestCnt, top: topY, bot: botY };
    }
    _pinkBtnFrameCache = { at: _frameAt, frameRef: f, res: ans };
    return ans;
}

/**
 * 【v24 删除】btnBandStillPink() —— v23 用它「只采 25 个像素」判按钮还在不在，
 *   但它是按「按钮行 y」采样的，弹窗上下位移几像素就会误判成「已关」。
 *   v24 统一用 findPinkButton()（整条 0.540~0.712H 带重扫）判，判据更硬，
 *   代价是每次多几十毫秒 —— 比误判后残留弹窗划算。
 */

/**
 * 【v24】关窗专用「轻点」：按一下就松手，不等动画。
 *
 * 为什么不能复用 safeClick：它每次点完固定 pauseSleep(random(480,760))。
 *   结果弹窗的 X 要按偏移试 1~4 次，每次都吃半秒以上，加上截帧复核，
 *   最坏就是「7 秒才关」。关窗不需要这么长的冷却 —— 弹窗是模态的，
 *   点歪了也只是点在遮罩上，不会误触背后的直播间。
 */
function fastTap(x, y) {
    let tx = Math.max(8, Math.min(W - 8, Math.floor(x) + random(-3, 3)));
    let ty = Math.max(8, Math.min(H - 8, Math.floor(y) + random(-3, 3)));
    try { press(tx, ty, random(38, 62)); } catch (e) { }
    dropFrame();       // 这一帧已经过期，下次判据必须重新截
    sleep(110);        // 只给 UI 响应时间，不等淡出动画
}

/** 【v24】无障碍找「我知道了」按钮的坐标（比 OCR 快一个数量级） */
function findKnowNode() {
    try {
        let n = textContains("我知道了")
            .boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(45);
        if (n) { let b = n.bounds(); return { x: b.centerX(), y: b.centerY() }; }
    } catch (e) { }
    try {
        let n2 = descContains("我知道了")
            .boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(35);
        if (n2) { let b2 = n2.bounds(); return { x: b2.centerX(), y: b2.centerY() }; }
    } catch (e) { }
    return null;
}

/**
 * 【v23】1~3 秒关掉开奖结果弹窗（未中奖 / 中了券）。【v24】实测压到 0.4~1.6 秒。
 *
 * 实拍（用户 11-24 两张截图）：这两张弹窗结构一样 —— 中间内容，底部一个粉红大按钮
 *   （「领取并使用」/「我知道了」），按钮正下方约 0.148H 是一个「深色圆盘 + 白 X」。
 *   必须点那个 X：点「领取并使用」会跳出直播间。
 *
 * v24 的两处提速：
 *   ① 点完不再等 480~760ms，改用 fastTap + 「粉色按钮行还在不在」的像素判据；
 *   ② 整个流程 2.4 秒硬预算，超了立刻交回 closePopupSmart，不再无上限地试。
 *
 * hint = { btnX, btnY }（可空，空了自己找）
 */
function hasResidualPopupQuick() {
    try {
        if (textContains("一键发表评论").findOne(22)) return true;
        if (textContains("我知道了").boundsInside(0, Math.floor(H * 0.20), W, Math.floor(H * 0.86)).findOne(22)) return true;
        if (textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, Math.floor(H * 0.96)).findOne(22)) return true;
        if (textContains("请勿离开直播间").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(22)) return true;
        if (textContains("超级福袋").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(22)) return true;
        if (textContains("开奖结束").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(22)) return true;
        if (textContains("本场已结束").boundsInside(0, Math.floor(H * 0.30), W, Math.floor(H * 0.96)).findOne(22)) return true;
    } catch (e) { }
    let pb = findPinkButton();
    if (pb) {
        try {
            let modalItems = ocrRegion(0, Math.floor(H * 0.30), W, Math.floor(H * 0.52), 1.0);
            let cls = classifyBlockingPopupText(modalItems);
            if (cls.ok) return true;
            recordFalsePinkCheck(null, pb);
            return false;
        } catch (e) { }
    }
    try {
        let hdr = ocrRegion(0, Math.floor(H * 0.33), W, Math.floor(H * 0.16), 1.0);
        let hs = "";
        for (let i = 0; i < hdr.length; i++) hs += (hdr[i].text || "");
        let kws = ["超级福袋", "福袋奖品", "完成任务", "抽取奖品", "参与任务抽奖", "等待开奖",
            "开奖结束", "本场已结束", "已开奖", "查看全部名单", "抖音月付"];
        for (let k = 0; k < kws.length; k++) if (hs.indexOf(kws[k]) !== -1) return true;
    } catch (e) { }
    return false;
}

function finishIfResultAndUnderlyingCleared() {
    sleep(130);
    dropFrame();
    if (!hasResidualPopupQuick()) return true;
    let ys = [0.262, 0.225];
    for (let i = 0; i < ys.length; i++) {
        if (detectProductOverlay(false)) return false;
        fastTap(Math.floor(W * 0.5), Math.floor(H * ys[i]));
        sleep(140);
        dropFrame();
        if (!hasResidualPopupQuick()) return true;
    }
    return false;
}

function closeResultFast(hint) {
    let t0 = Date.now();
    let budget = 2600;
    if (dismissCommentActionMenuIfOpen()) return false;
    let kn = findKnowNode();
    if (!kn && (!hint || (!(hint.btnY > 0) && !hint.btnText && !hint.verifiedModal))) {
        let vm = verifyBlockingPopupModal(findPinkButton());
        if (!vm || !vm.ok || vm.kind === "FUDAI") return false;
        if (vm.hint) hint = vm.hint;
    }
    let btnTxt = (hint && hint.btnText) ? String(hint.btnText) : "";
    let isCouponAction = /(?:领取|去使用|立即使用|开心收下|开心领取)/.test(btnTxt);

    // ① 图1/图2：「我知道了 / 知道了」按钮可以直接点（与人工一样一下关闭）；图3「领取并使用」严禁点击，只走下方 X
    if (kn) {
        fastTap(kn.x, kn.y);
        sleep(110);
        if (finishIfResultAndUnderlyingCleared()) return true;
    }
    if (!isCouponAction && hint && hint.btnY > 0 && btnTxt && btnTxt.indexOf("知道") !== -1) {
        fastTap(hint.btnX > 0 ? Math.floor(hint.btnX) : Math.floor(W * 0.5), Math.floor(hint.btnY));
        sleep(110);
        if (finishIfResultAndUnderlyingCleared()) return true;
    }

    // ② 点弹窗底部的圆圈白 X：图1/图2/图3 统一在 0.816H 上下（优惠券弹窗必走此路，绝不碰「领取并使用」）
    let pb = findPinkButton();
    let anchorEntries = [];
    if (hint && hint.btnY > 0) {
        let isOcrTextAnchor = !!(hint.btnText && String(hint.btnText).length > 0);
        let offsAnchor = (isCouponAction && hint.btnY > H * 0.68)
            ? [0.055, 0.068, 0.042]
            : (isOcrTextAnchor ? [0.191, 0.178, 0.205, 0.164] : [0.160, 0.146, 0.174, 0.192]);
        anchorEntries.push({
            y: Math.floor(hint.btnY),
            x: hint.btnX > 0 ? Math.floor(hint.btnX) : Math.floor(W * 0.5),
            offs: offsAnchor
        });
    }
    if (pb && (!anchorEntries.length || Math.abs(anchorEntries[0].y - pb.y) > H * 0.012)) {
        // 无文字 hint 时图1/图3 白 X 实测稳落在 0.816H，放最前确保 1 下秒关，不先试易偏的 0.84H
        if (!hint || !hint.btnText) {
            anchorEntries.push({ y: Math.floor(H * 0.816), x: Math.floor(W * 0.500), offs: [0, 0.014, -0.014] });
        }
        anchorEntries.push({
            y: pb.y,
            x: Math.floor(W * 0.5),
            offs: [0.160, 0.146, 0.174, 0.192]
        });
    }
    if (hint && hint.btnText) {
        anchorEntries.push({ y: Math.floor(H * 0.816), x: Math.floor(W * 0.500), offs: [0, 0.014, -0.014] });
    } else if (!pb) {
        anchorEntries.push({ y: Math.floor(H * 0.816), x: Math.floor(W * 0.500), offs: [0, 0.014, -0.014] });
    }

    for (let a = 0; a < anchorEntries.length; a++) {
        let ent = anchorEntries[a];
        for (let i = 0; i < ent.offs.length; i++) {
            if (Date.now() - t0 > budget) return false;
            if (dismissCommentActionMenuIfOpen()) return false;
            let y = Math.floor(ent.y + H * ent.offs[i]);
            if (y > H * 0.955 || y < H * 0.750) continue;
            let x = (a === 0 && i === 0) ? ent.x : Math.floor(W * 0.5);
            fastTap(x, y);
            sleep(110);
            if (finishIfResultAndUnderlyingCleared()) return true;
        }
    }
    return false;
}

/**
 * 从 handleResult 那次 OCR 的 items 里挑出「底部大按钮」的坐标，传给 closeResultFast。
 * 一次 OCR 两用：既判结果，又当关闭锚点 —— 省掉关闭流程里的第一次全屏 OCR。
 */
function buildCloseHint(items) {
    if (!items || !items.length) return null;
    let kws = ["领取并使用", "我知道了", "去使用", "开心收下", "立即使用", "开心领取", "知道了", "收下"];
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text || "";
        for (let k = 0; k < kws.length; k++) {
            if (t.indexOf(kws[k]) !== -1) {
                return { btnX: items[i].x, btnY: items[i].y, btnText: t };
            }
        }
    }
    return null;
}

function closeResultPopup(aggressive, hint) {
    if (!aggressive && !hint) return closePopupSmart(aggressive);
    let t0 = Date.now();
    if (closeResultFast(hint)) {
        let used = Date.now() - t0;
        // 正常 0.4~1.6 秒。超过 1.8 秒说明这次走了多次偏移，记一笔方便回头查。
        if (used > 1800) log("结果弹窗关了，但花了 " + (used / 1000).toFixed(1) + " 秒（偏慢）");
        return true;
    }
    let ok = closePopupSmart(aggressive);
    log("⚠ 快速关窗没成功（用了 " + (Date.now() - t0) + " 毫秒），已退回多点验证：" +
        (ok ? "已关掉" : "还没关掉"));
    return ok;
}

// 【v23 删除】closeCouponPopup()：券弹窗现在走 closeResultPopup(true, hint)，
//   与「未中奖」弹窗共用同一套 1~3 秒快速关窗，这个函数已零调用。

/**
 * 压哨前复核时间：如果这个袋的开奖时间还只是「胶囊估算」（endAtSrc !== "popup"），
 * 在剩余 90 秒内点开一次弹窗，用「XX:XX 后开奖」把它校正成权威时间。
 * 胶囊实测能偏 30~60 秒，锁房锁错时刻会直接错过开奖。
 * 每 3 分钟最多复核一次，已确认过（endAtSrc === "popup"）的袋直接跳过。
 */
function confirmTimeBeforeLock(room) {
    if (!room) return;
    if (room.endAtSrc === "popup" && room.endAt > Date.now() + 5000) return;
    if (room.endAt > 0) {
        let rem0 = (room.endAt - Date.now()) / 1000;
        if (rem0 > 90 || rem0 < 5) return;
    }
    if (Date.now() - (room.lastPillConfirmAt || 0) < 120000) return;
    let b = findFudai(false, 0);
    if (!b) return;
    room.lastPillConfirmAt = Date.now();
    log("[" + room.name + "] 锁房前开窗确认权威弹窗时间");
    let opened = ensurePopupOpen(room, b);
    if (opened === "DRAW_SETTLED") return "DRAW_SETTLED";
    if (opened !== "OK") return;
    let d = consumeOpenedPopupDetail(room, 0);
    let ttC = readPopupTimeRetry(room, b, d);
    if (ttC.sec > 0) {
        applyPopupTime(room, ttC.sec);
    }
    if (hasRedJoinButton(d)) {
        room.isJoined = false;
        room.verifiedBagKey = "";
    } else if (d.joinedStrong) {
        if (!room.isJoined) {
            room.isJoined = true;
            room.joinedAt = Date.now();
            countJoinOnce(room, "复核时弹窗显示任务已完成");
        }
        room.joinWeak = false;
        room.joinProof = "strong";
        if (room.endAtSrc === "popup") markRoomBagVerified(room);
    }
    closePopup();
}

function repairJoinIfNeeded(room) {
    if (!room || !room.isJoined || !room.endAt) return false;
    if (isRoomBagVerified(room)) return false;
    let rem = (room.endAt - Date.now()) / 1000;
    if (rem < 25 || rem > 300) return false;
    if (room.joinRepairedAt && Date.now() - room.joinRepairedAt < 600000) return false;
    room.joinRepairedAt = Date.now();

    let bag = findFudai(false, 0);
    if (!bag) return false;
    let opened = ensurePopupOpen(room, bag);
    if (opened === "DRAW_SETTLED") return "DRAW_SETTLED";
    if (opened !== "OK") return false;
    let d = consumeOpenedPopupDetail(room, 0);
    if (!hasRedJoinButton(d)) {
        if (d.joinedStrong && room.endAtSrc === "popup") {
            room.joinWeak = false;
            room.joinProof = "strong";
            markRoomBagVerified(room);
        }
        closePopup();
        return false;
    }

    log("⚠ [" + room.name + "] 开奖前复核：红按钮/未达成仍在 → 立即补报");
    room.isJoined = false;
    room.joinedAt = 0;
    room.verifiedBagKey = "";
    room.flowCount = Math.max(0, (room.flowCount || 0) - 1);   // 补报不算新的一轮
    let ok = joinFlow(room, bag, d);
    if (!ok) log("⚠ [" + room.name + "] 补报仍没通过校验，开奖前会再试");
    return ok;
}

// -------------------- 锁房等开奖 --------------------

/**
 * 【v32】守房验证 / 锁房验证共用判定（防 280ms 半开弹窗动画帧误清已报名）。
 * 先判红按钮/未达成；未见强已报名时先等 420ms 对底部任务区(0.68~0.96H)做 2.0× 微距补扫，
 * 避免仅因动画未落稳或粉字漏读就把已报房间强行抹成未报。
 */
function verifyJoinedPopupState(room, bag, dInit) {
    let d = dInit || consumeOpenedPopupDetail(room, 0);
    if (isDrawEndedPopup(d)) {
        let reV = recheckDrawEndedPopup(room, bag, d);
        d = reV.d;
        if (reV.ended) return { state: "DRAW_ENDED", detail: d };
    }
    if (hasRedJoinButton(d)) return { state: "TODO", detail: d };
    if (d.joinedStrong) return { state: "JOINED", detail: d };

    pauseSleep(420);
    dropFrame();
    let d2 = readPopupDetail(0);
    if (isDrawEndedPopup(d2)) return { state: "DRAW_ENDED", detail: d2 };
    if (hasRedJoinButton(d2)) return { state: "TODO", detail: d2 };
    if (d2.joinedStrong) return { state: "JOINED", detail: d2 };
    try {
        let itemsTask = ocrRegion(0, Math.floor(H * 0.68), W, Math.floor(H * 0.28), 2.0);
        let fullTask = "";
        for (let i = 0; i < itemsTask.length; i++) fullTask += (itemsTask[i].text || "") + " ";
        fullTask = fullTask.replace(/[\s\u00a0\u3000]+/g, "");
        if (fullTask.indexOf("一键发表评论") !== -1 || fullTask.indexOf("未达成") !== -1 ||
            fullTask.indexOf("去完成") !== -1 || fullTask.indexOf("立即参与") !== -1) {
            return { state: "TODO", detail: d2 };
        }
        if (fullTask.indexOf("任务已完成") !== -1 || fullTask.indexOf("等待开奖") !== -1 ||
            fullTask.indexOf("请勿离开") !== -1 || fullTask.indexOf("抽奖资格") !== -1 ||
            (fullTask.indexOf("已达成") !== -1 && !findJoinButtonByBand())) {
            return { state: "JOINED", detail: d2 };
        }
    } catch (e) { }
    return { state: "UNCERTAIN", detail: d2 };
}

function lockUntilDraw(room) {
    // 【v8】进门先核位置：下面 confirmTimeBeforeLock / repairJoinIfNeeded 也会
    //   读画面写 room，人刚手动切走时，这两步就会先把别房的数据写进来。
    if (!stillInRoom(room, "锁房前")) {
        log("[" + room.name + "] 锁房前就不在本房，放弃本次锁房");
        return "LEFT";
    }
    if (confirmTimeBeforeLock(room) === "DRAW_SETTLED") return "DREW";
    if (repairJoinIfNeeded(room) === "DRAW_SETTLED") return "DREW";
    let rem = room.endAt > 0 ? Math.round((room.endAt - Date.now()) / 1000) : 0;
    log("🔒 锁房等开奖 [" + room.name + "] 剩余 " + fmtSec(rem));
    updateFloaty("锁房:" + shortName(room.name) + " " + fmtSec(rem));

    let hardStop = Date.now() + 16 * 60 * 1000;
    let guardAt = 0;
    let closedAt = 0;
    while (Date.now() < hardStop) {
        waitIfPaused();
        // 【v11】人点了浮窗按钮 → 立刻收手。锁房最长能等 16 分钟，
        //   不在这里打断的话，按钮看起来就是「点了没反应」。
        if (manualPending()) {
            log("[" + room.name + "] 收到手动指令（" + manualLabel(manualReq) + "），锁房中断，状态不动");
            return "LEFT";
        }
        // 【v8】每 2 秒核一次位置。每轮都 readTitle 不行：节点读不到时会退化成 OCR，
        //   把 900ms 的循环拖成 2.5 秒，反而拖慢开奖瞬间的响应。
        //   人手动切房、转场落点偏了之后，下面读到的倒计时和「已参与」都是别房的；
        //   写进 room 就把本房时间算错、开奖错过。发现位置不对立刻收手，状态一点不动。
        if (Date.now() - guardAt >= 2000) {
            guardAt = Date.now();
            if (!stillInRoom(room, "锁房")) {
                log("[" + room.name + "] 锁房中断：已不在本房，状态保持不动（不当作开奖）");
                return "LEFT";
            }
        }
        // 【v9】主播在开奖前下播：stillInRoom 读不到标题时会「放行」，于是这里会
        //   一直空等到 endAt（可能好几分钟）。每 15 秒补一次下播确认，命中就提前收手。
        //   读得到标题时 confirmRoomClosed 第一步就返回，几乎不花时间。
        if (Date.now() - closedAt >= 5000) {
            closedAt = Date.now();
            // 【v28】锁房期间主播下播：先认「直播已结束」的下播页（结构判据更硬），
            //   命中就回关注列表重进 —— 不在下播页上死等到 endAt。
            //   5 秒查一次：下播后最多浪费 5 秒，又不至于把 900ms 的循环拖慢。
            if (isEndedPageFast()) {
                log("[" + room.name + "] 锁房期间主播下播 → 回关注列表重进");
                escapeEndedPage(room, "");
                return "LEFT";
            }
            if (pageLooksEndedFast() && !readTitle()) {
                let ckL = confirmRoomClosed();
                if (ckL) {
                    markRoomClosed(room, ckL);
                    return "CLOSED";
                }
            }
        }
        let r = handleResult(room, false);
        if (r === "TIMEBUG") {
            // 【v23】时间异常：这间房的时间不可信，别在这里死等，交回主循环换房。
            log("[" + room.name + "] 时间异常 \u2192 退出锁房，先去别的房");
            return "LEFT";
        }
        if (r !== "NONE") {
            log("[" + room.name + "] 开奖: " + r);
            act("draw", r === "WIN" ? "中奖了！" : (r === "LOSE" ? "未中奖" : (r === "COUPON" ? "只中了券" : String(r))), r === "WIN" ? 1 : -1);
            room.drewAt = Date.now();
            resetRoomBag(room);
            return "DREW";
        }

        let b = (!isRoomBagVerified(room) && room.isJoined && room.endAt > Date.now() + cfgNum("verifyMinRemainSec", 30, 10, 120) * 1000)
            ? findFudai(false, 0) : null;
        if (b) {
            let sinceJoinL = Date.now() - (room.joinedAt || 0);
            if (sinceJoinL > 4000 && (!room.verifyFailAt || Date.now() - room.verifyFailAt > 15000)) {
                let opL = ensurePopupOpen(room, b);
                if (opL === "DRAW_SETTLED") return "DREW";
                if (opL !== "OK") {
                    room.verifyFailAt = Date.now();
                } else {
                    let vrL = verifyJoinedPopupState(room, b);
                    let dL = vrL.detail;
                    if (vrL.state === "TODO") {
                        log("⚠ [" + room.name + "] 锁房单次验证：红按钮/未达成仍在 → 原地补报");
                        room.isJoined = false;
                        room.joinedAt = 0;
                        room.verifiedBagKey = "";
                        if (joinFlow(room, b, dL)) continue;
                        closePopup();
                        room.verifyFailAt = Date.now();
                        room.nextJoinTryAt = Date.now() + 25000;
                    } else if (vrL.state === "DRAW_ENDED") {
                        closePopup();
                        if (room.endAt > Date.now() + 3000) {
                            markTimeBug(room, "锁房验证：弹窗已「开奖结束」但左上角还有袋");
                            return "LEFT";
                        }
                    } else if (vrL.state === "JOINED") {
                        let ttL = (dL && dL.isFudai) ? readPopupTimeRetry(room, b, dL) : { sec: 0 };
                        if (ttL.sec > 0) {
                            applyPopupTime(room, ttL.sec);
                            log("[" + room.name + "] 锁房单次验证通过：已报名，时间同步为 " +
                                fmtSec((room.endAt - Date.now()) / 1000));
                        } else {
                            log("[" + room.name + "] 锁房单次验证通过：已报名（时间沿用原值）");
                        }
                        room.joinWeak = false;
                        room.joinProof = "strong";
                        if (room.endAtSrc === "popup") markRoomBagVerified(room);
                        else room.verifyFailAt = Date.now();
                        closePopup();
                    } else {
                        log("[" + room.name + "] 锁房验证弹窗文字未读全且无红按钮 → 暂保留已报名状态");
                        room.verifyFailAt = Date.now();
                        closePopup();
                    }
                }
            }
        }

        let left = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : 0;
        if (room.endAt <= 0) {
            if (room.drewAt && Date.now() - room.drewAt < 10000) return "DREW";
            break;
        }
        if (Date.now() > room.endAt + 20000) break;
        if (room.endAt > 0 && left < 8) {
            // 开奖瞬间，不做点赞/滑动
        } else {
            humanLike();
        }
        updateFloaty((room.isJoined ? "等开奖 " : "验证中 ") + fmtSec(Math.max(0, left)));
        // 【v24】最后 15 秒把轮询从 900ms 收紧到 420ms；【1分钟-2】改用可中断睡眠，点「验」100ms 内退出锁房
        pauseSleepManual((room.endAt > 0 && left < 15) ? 420 : 900);
        if (manualPending()) {
            log("[" + room.name + "] 收到手动指令（" + manualLabel(manualReq) + "），锁房立即让路");
            return "LEFT";
        }
    }

    // 补抓结果弹窗（别的房间要开奖就提前收手）
    // 【v5】旧版按 hasImminentDraw(35) 判：A、C 差 36 秒时 36>35 判不出来，
    // 这里会老老实实等满 12 秒才走，正好把赶去 C 房的时间吃光。改成「赶得上就走」。
    let t2 = Date.now();
    let sawResult = false;
    let guardAt2 = 0;
    while (Date.now() - t2 < 12000) {
        if (Date.now() - guardAt2 >= 2000) {
            guardAt2 = Date.now();
            if (!stillInRoom(room, "补抓结果")) {
                log("[" + room.name + "] 补抓结果时已不在本房，放弃本轮收尾");
                return "LEFT";
            }
        }
        let u3 = urgentDrawRoom(room, 70);
        if (u3) {
            log("[" + room.name + "] " + shortName(u3.room.name) + " 只剩 " + fmtSec(u3.rem) +
                "，结果窗不等了，立刻过去");
            break;
        }
        let r2 = handleResult(room, true);
        if (r2 !== "NONE") { sawResult = true; break; }
        pauseSleep(600);
    }
    if (sawResult) {
        room.drewAt = Date.now();
        resetRoomBag(room);
        log("[" + room.name + "] 本轮开奖处理完毕，继续巡查");
        return "DREW";
    }

    // 【v8】到点却一个结果都没抓到：多半是时间算错了（v7 的跨房串读就会这样），
    //   或者结果窗被人手动关掉。v7 这时照样 drewAt=now + resetRoomBag，等于对外宣称
    //   「这袋开完了」，主循环接着 15 分钟内反复给它挂「待回访」，调度器再反复把房间
    //   捞出来 —— 这是来回滑的另一半燃料。
    //   现在：清袋但**不设 drewAt**（不宣称开奖），挂 REVISIT + 90 秒冷却，
    //   到时回去重新读一次真实时间，时间对不上会自然纠正。
    resetRoomBag(room);
    room.bagState = "REVISIT";
    room.lastCheckedAt = Date.now();
    room.noneUntil = Date.now() + 90000;
    log("[" + room.name + "] 到点但没抓到开奖结果（可能是时间算错/结果窗已关），90 秒后回访核对");
    return "TIMEOUT";
}

/**
 * 【v9】边界感知强刷：滑走一格再滑回，逼直播间重新渲染（新福袋才会出来）。
 *
 * v8 固定「先下滑」：在关注流最后一间，下滑压根翻不动页 —— slideOne 读到的还是本房，
 * 函数当成「手势没生效，还在本房」直接 return true。一个像素都没动，postDrawRefresh
 * 却以为强刷过了，接着再等 18 秒、再「强刷」，无限空转，新袋永远等不到。
 *
 * v9 的四步：
 *   ① 本房是 order 最后一间 / 之前探测过「后面没房」→ 优先上滑（不浪费一次下滑）；
 *   ② 该方向翻不动页 → 换反方向再试一次（自动纠错「order 还没缩水」的情况）；
 *   ③ 两个方向都翻不动 → 只剩这一间：用边界强刷距离（edgeSwipePct，默认 30%）
 *      下滑冲出关注流，再用同样距离滑回来（实测 18% 冲不出去、30% 可以）；
 *   ④ 滑到的不登记进 order —— 推荐流的随机直播间一旦被当成「关注房」，会被巡查、
 *      报名，还会把 travelTo 的格数算错，整张房间表就废了。
 *
 * 返回："OK" 真的离开过并回到本房 / "NOMOVE" 两边都翻不动 / "LOST" 没回到本房
 */
function slideAwayAndBack(room) {
    let res = _slideAwayAndBackCore(room);
    if (res === "OK") noteScriptRoom(curName || (room && room.name) || "");
    else if (res === "LOST" && isLiveList()) noteScriptRoom("");
    return res;
}

function _slideAwayAndBackCore(room) {
    let before = readTitle() || room.name;
    // 【v8】进来时已经不在本房（人手动切走/上一步落点偏了）→ 不要滑走，
    //   否则「滑一格再滑回」会从别的位置出发，回来的也不是本房。
    if (!sameShop(before, room.name)) {
        log("[" + room.name + "] 强刷前发现已在「" + shortName(before) + "」，不再滑走");
        setCursor(before);
        return "LOST";
    }

    let pct = swipePctCfg();
    let edgePct = cfgNum("edgeSwipePct", 30, 20, 45);
    let lastIdx = order.length - 1;
    let tail = (lastIdx >= 0 && curPos >= lastIdx) || (room.tailAt || 0) > 0;
    // 最后一间优先上滑；普通房优先下滑（顺着巡查方向）
    let firstDirs = tail ? [-1, 1] : [1, -1];
    let movedDir = 0, movedPct = pct;

    for (let k = 0; k < firstDirs.length; k++) {
        let d = firstDirs[k];
        if (trySlideAway(room, d, pct, before)) { movedDir = d; movedPct = pct; break; }
        if (d > 0) {
            // 往下翻不动页 = 物理确认「本房后面没有关注房了」，记下来供下次直接用
            if (!room.tailAt) {
                room.tailAt = Date.now();
                log("[" + room.name + "] 确认本房是关注流最后一间（下滑翻不动页）");
            }
        }
    }

    // 两个方向都翻不动 → 只剩这一间，用边界距离猛地冲出去
    if (!movedDir) {
        log("[" + room.name + "] 上下都翻不动页（可能只剩这一间），用 " + edgePct + "% 冲出关注流再回来");
        if (trySlideAway(room, 1, edgePct, before)) { movedDir = 1; movedPct = edgePct; }
        else if (trySlideAway(room, -1, edgePct, before)) { movedDir = -1; movedPct = edgePct; }
        else {
            log("[" + room.name + "] 边界距离 " + edgePct + "% 也翻不动页，本房无法强刷");
            return "NOMOVE";
        }
    }

    // 滑回：方向取反，距离用「出去时那一档」
    pauseSleep(random(450, 750));
    for (let k = 0; k < 3; k++) {
        swipeOnePct(-movedDir, movedPct);
        lastNavAt = Date.now();
        dropFrame();
        pauseSleep(random(700, 950));
        for (let j = 0; j < 2; j++) {
            let back = readTitle();
            if (back && sameShop(back, room.name)) { setCursor(room.name); return "OK"; }
            if (back) break;
            pauseSleep(450);
        }
    }
    // 读不到名称 / 回不来 → 按名字导航回去
    if (travelTo(room.name)) { setCursor(room.name); return "OK"; }
    // 【v9】还不行就退回列表页、按名字重进。绝不能就这么停在推荐流的随机直播间上：
    //   主循环读到它的店名会 syncOrder 登记成「关注房」，之后就被当成本流的一间去巡查、
    //   报名，order 的格数也全错。宁可多花十几秒回到确定的位置。
    log("[" + room.name + "] 强刷后回不来，退回列表页按名字重进");
    if (ensureLiveList() && enterFromListByName(room.name)) {
        setCursor(room.name);
        return "OK";
    }
    let t = readTitle();
    if (t) setCursor(t);
    return "LOST";
}

/**
 * 【v9】强刷单步：按给定距离滑一格，确认真的翻页了才返回 true。
 * 滑过去的那间只更新游标，绝不新增 order 条目 —— 只有 discoveryPhaseC 和
 * travelTo 里的 syncOrder 才能往 order 里加房，否则推荐流的随机直播间
 * 会被登记成「关注房」，之后被巡查、被报名，navigate 的格数也全错。
 */
function trySlideAway(room, d, pct, before) {
    let name = slideByPct(d, pct, before);
    if (!name) return false;
    if (sameShop(name, room.name)) return false;   // 还在本房 = 这个方向翻不动
    let idx = indexInOrder(name);
    if (idx !== -1) { curPos = idx; curName = name; }
    log("[" + room.name + "] 强刷离开 → 「" + shortName(name) + "」(" + pct + "%)");
    return true;
}

// ==================== 10.7 直播间关闭 / 关注流见底（v9 新增） ====================

// 抖音下播时页面上会出现的文案。用文字而不是截图模板：
//   模板对分辨率、皮肤、暗色模式都敏感；文字只要 OCR 能认就行，
//   用户也不需要专门去截一张「直播已结束」的图。
let ENDED_KWS = ["直播已结束", "本场直播已结束", "本场已结束", "直播结束",
    "主播已离开", "主播已下播", "直播已关闭", "房间已关闭", "直播间已关闭", "直播已下线", "主播暂时离开"];
let ENDED_SUB_KWS = ["人看过", "看过", "看看店铺", "进入店铺", "进店", "更多商品",
    "换个", "直播推荐", "为你推荐", "更多直播", "热门直播", "点击重播", "查看回放", "预约下一场", "关注主播"];

/**
 * 【v9】只查无障碍节点的「是不是下播了」。
 * 走节点查询是毫秒级，适合放进等袋/锁房的循环里轮询；OCR 版（pageLooksEnded）
 * 一次要 0.5 秒，只能在退出时用一次。
 */
function pageLooksEndedFast() {
    if (hasLiveInputQuick() || readTitleNodeOnly()) return "";
    try {
        for (let i = 0; i < ENDED_KWS.length; i++) {
            if (textContains(ENDED_KWS[i]).findOnce()) return ENDED_KWS[i];
        }
    } catch (e) { }
    return "";
}

/**
 * 【v9/v42】当前画面像不像「主播已下播」。
 * 先用节点快判，再补一次 OCR（0.06~0.78H 覆盖顶部「直播已结束」横幅与中下部店铺区）。
 */
function pageLooksEnded() {
    let fast = pageLooksEndedFast();
    if (fast) return fast;
    if (hasLiveInputQuick() || readTitleNodeOnly()) return "";
    let items = ocrRegion(0, Math.floor(H * 0.06), W, Math.floor(H * 0.72), 1.0);
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text || "";
        for (let k = 0; k < ENDED_KWS.length; k++) {
            if (t.indexOf(ENDED_KWS[k]) !== -1) return ENDED_KWS[k];
        }
    }
    return "";
}

/**
 * 【v9】确认直播间真的关了。三道闸，任何一道不过都当「没关」：
 *   ① 店名读得到 → 房间还在，直接否掉（下播后标题栏会消失）；
 *   ② 第一次命中结束后等 0.9 秒再读一次店名，还是读不到才继续；
 *   ③ 第二次仍然命中结束后文案。
 * 误判一次的代价是「把这间房从巡查表里删掉」，比多花 2 秒确认大得多。
 */
function confirmRoomClosed() {
    if (readTitle()) return "";
    let k1 = pageLooksEnded();
    if (!k1) return "";
    pauseSleep(900);
    dropFrame();
    if (readTitle()) return "";
    let k2 = pageLooksEnded();
    if (!k2) return "";
    return k2;
}

/**
 * 【v9】把一间房标记为「已关闭」并从 order 摘掉。
 *
 * 不摘掉的后果：pickTimeGapRoom / pickRescanRoom / pickStalestRoom 会永远把它
 * 当「待补抓的未知房」反复派过去；travelTo 又因为 order 里多了一间不存在的房，
 * 格数全算偏 → 滑不到 → navFailUntil 30 秒 → 再派，死循环。
 *
 * order 空 = 关注流里一间都没了 → 交给主循环收尾（退桌面）。
 */
function markRoomClosed(room, why, keepSlot) {
    if (!room) return;
    let keep = (keepSlot !== false);
    let idx = indexInOrder(room.name);
    let firstClose = !room.closed;
    room.closed = true;
    room.closedAt = room.closedAt || Date.now();
    room.inFeedSlot = (idx !== -1) ? keep : false;
    noteRecentClosedName(room.name);
    room.bagState = "CLOSED";
    room.endAt = 0;
    room.endAtSrc = "";
    room.isJoined = false;
    room.joinedAt = 0;
    room.needTime = false;
    room.hasBag = false;
    room.visitPurpose = "";
    room.timeGapTriedAt = 0;
    room.refreshCnt = 0;

    if (idx !== -1) {
        // 【v36】不再从 order[] 抹除位置！原位保留第 (idx+1) 号并在浮窗本行显示「已下播」，
        //   之后滑动遇此槽位直接滑过（若后续在流里已跳空则仅设 inFeedSlot=false，不乱排号）。
        if (firstClose) {
            log("[" + room.name + "] 直播间已关闭" + (why ? "（" + why + "）" : "") +
                " → 原位第 " + (idx + 1) + " 格保留标注「已下播」（还剩活跃 " + activeOrderCount() + "/" + order.length + " 间）");
        }
        if (activeOrderCount() === 0 || (targetOrderRooms().length > 0 && activeTargetCount() === 0 && allTargetKeywordsMatchedOrClosed())) finishNoRooms("目标直播间已全部关闭");
    } else {
        addClosedBadge(room.name, false);
        if (firstClose) {
            log("[" + room.name + "] 直播间已关闭" + (why ? "（" + why + "）" : "") + "（不在主巡查表内）");
        }
        if (order.length === 0) finishNoRooms("关注列表里已没有正在直播的房间");
    }
}

// ==================== 10.8 「直播已结束」下播页（v28 新增） ====================

/**
 * 【v28】这一屏是不是「直播已结束」的下播页。
 *
 * 判据是「两组文案同时命中」，不是单个词：
 *   下播页固定有「直播已结束」（少数版本是「主播已离开」），并且一定跟着
 *   「X.X万人看过」（下播后不再显示在线人数）或「看看店铺的更多商品」。
 *   弹幕里观众刷一句「直播结束了」只会命中第一组，不会命中第二组。
 *
 * 代价：正常直播间里 2~4 次 findOne，约 60~150ms。只放在「读不到店名 / 滑不动」的分支上，
 *   正常路径一次都不调用。
 */
function isEndedPageFast() {
    if (hasLiveInputQuick() || readTitleNodeOnly()) return false;
    let kw = false;
    try {
        for (let i = 0; i < ENDED_KWS.length; i++) {
            if (textContains(ENDED_KWS[i]).findOnce()) { kw = true; break; }
        }
    } catch (e) { }
    if (!kw) return false;
    // 顶部左上角店名区明确标着「正在直播」且不是下播标题时才排除，不再被推荐卡「正在直播」反否
    try {
        if (textContains("正在直播").boundsInside(0, 0, Math.floor(W * 0.65), Math.floor(H * 0.11)).findOnce()) return false;
    } catch (e) { }
    try {
        for (let j = 0; j < ENDED_SUB_KWS.length; j++) {
            if (textContains(ENDED_SUB_KWS[j]).findOnce()) return true;
        }
    } catch (e) { }
    return false;
}

// 【v29/v42】节点 + 全带(0.06~0.78H) OCR 双保险识别「直播已结束」下播页
function isEndedPage(allowOcr) {
    if (isEndedPageFast()) return true;
    if (!allowOcr) return false;
    if (hasLiveInputQuick() || readTitleNodeOnly()) return false;
    try {
        let body = ocrRegion(0, Math.floor(H * 0.06), W, Math.floor(H * 0.72), 1.0);
        let full = "";
        for (let i = 0; i < body.length; i++) full += (body[i].text || "");
        let hasMain = false;
        for (let k = 0; k < ENDED_KWS.length; k++) {
            if (full.indexOf(ENDED_KWS[k]) !== -1) { hasMain = true; break; }
        }
        if (!hasMain) return false;
        for (let j = 0; j < ENDED_SUB_KWS.length; j++) {
            if (full.indexOf(ENDED_SUB_KWS[j]) !== -1) return true;
        }
        // 已读不到直播间标题/输入栏且画面存在明确下播大字，直接确认下播页
        if (full.indexOf("说点什么") === -1 && full.indexOf("聊两句") === -1) return true;
    } catch (e) { }
    return false;
}

/**
 * 【v28】读下播页上的店名（头像下方那行）。
 *
 * 为什么不能用 curName：滑进下播页的那一刻，curName 还停在**上一间**（还在直播的）房。
 *   v24 就是拿 curName 去关房的 —— 结果是「把好房删掉，真正下播的那间留在表里」。
 *   轻则少一间，重则滑不回去（order 的物理顺序错位），是最伤的一类错。
 */
function readEndedName() {
    let isEndedNoise = function (s) {
        return /(看过|直播已结束|直播结束|本场直播|正在直播|更多直播|直播中|商品|逛逛店铺|进入店铺|店铺主页|结束|离开|推荐主播|推荐直播|为你推荐|下播|关闭|关注|已关注|重播|回放|逛逛)/.test(s);
    };
    // 1) 无障碍节点：下播页的店名可能在 0.08~0.48H 区间
    try {
        let nodes = className("android.widget.TextView")
            .boundsInside(0, Math.floor(H * 0.08), W, Math.floor(H * 0.48)).find();
        if (nodes && nodes.length) {
            let best = "", bestScore = 0;
            for (let i = 0; i < nodes.length; i++) {
                let t = "";
                try { t = nodes[i].text() || ""; } catch (e) { continue; }
                if (!t || isEndedNoise(t)) continue;
                let nm = cleanName(t);
                if (!isPlausibleTitle(nm)) continue;
                let sc = Math.min(nm.length, 10) / 10;
                if (/店$|旗舰$|官方$|直播间$/.test(nm)) sc += 2;
                if (sc > bestScore) { bestScore = sc; best = nm; }
            }
            if (best) return canonicalTitle(best, true);
        }
    } catch (e) { }
    // 2) OCR 兜底（0.08~0.46H）
    let items = ocrRegion(0, Math.floor(H * 0.08), W, Math.floor(H * 0.38), 1.35);
    let s = "";
    for (let i = 0; i < items.length; i++) {
        let t = items[i].text || "";
        if (!t || isEndedNoise(t)) continue;
        s += t;
    }
    let nm2 = cleanName(s);
    if (!isPlausibleTitle(nm2)) return "";
    return canonicalTitle(nm2, false);
}

/**
 * 【v28】点下播页右上角的 X，回关注列表。
 *
 * 这是全脚本**唯一**允许点右上角 X 的地方，调用前必须已经 isEndedPageFast() 确认。
 *   用户实测（2026-11-26 00:48）：下播页上点它会回到「关注」直播列表，不会关掉任何东西。
 *   在正常直播间里它仍然是「关闭直播间」—— 那条铁律没变。
 * 实测坐标（1080×1920 截图换算）：X 中心 x≈89.8%W、y≈6.4%H。
 */
function tapEndedCloseX() {
    // ① 无障碍：有些版本给了 desc="关闭"
    try {
        let n = descContains("关闭").boundsInside(Math.floor(W * 0.72), 0, W, Math.floor(H * 0.16)).findOne(40);
        if (n) {
            let b = n.bounds();
            try { press(b.centerX(), b.centerY(), 45); } catch (e) { }
            lastBackNavAt = Date.now();
            dropFrame();
            pauseSleep(1100);
            if (isLiveList() || !isEndedPage(true)) return true;
        }
    } catch (e) { }
    // ② 固定点：兼顾 v28 实测 (0.898, 0.064) 与 9 张截图右上角 X 实测 (0.938, 0.079)
    let pts = [[0.898, 0.064], [0.938, 0.079], [0.898, 0.075], [0.938, 0.064]];
    for (let i = 0; i < pts.length; i++) {
        let x = Math.floor(W * pts[i][0]);
        let y = Math.floor(H * pts[i][1]);
        try { press(x, y, 45); } catch (e) { }
        lastBackNavAt = Date.now();
        dropFrame();
        pauseSleep(1100);
        if (isLiveList() || !isEndedPage(true)) return true;
    }
    return false;
}

/** 【v28】记一个「已关」标签（浮窗展示用，最多留 4 个） */
function addClosedBadge(name, offList) {
    if (!name) return;
    for (let i = 0; i < closedBadges.length; i++) {
        if (sameShop(closedBadges[i].name, name)) {
            closedBadges[i].at = Date.now();
            // 不把「在巡查表里」改成「不在」：先 markRoomClosed 再 escapeEndedPage 时，
            //   第二遍找不到房间是正常的，别把「已关」写成「已下播(未巡查)」。
            return;
        }
    }
    closedBadges.push({ name: name, at: Date.now(), offList: !!offList });
    while (closedBadges.length > 4) closedBadges.shift();
}

/** 【v28】重新开播时把「已关」标签摘掉 */
function clearClosedBadge(name) {
    if (!name) return;
    for (let i = closedBadges.length - 1; i >= 0; i--) {
        if (sameShop(closedBadges[i].name, name)) closedBadges.splice(i, 1);
    }
}

/**
 * 【v28】下播页 → 只关这一间 → 点 X 回关注列表 → 进一间能播的房。
 *
 * 返回值：
 *   "OK"   已经回到某个直播间（按名字重进的，或列表第一张卡）
 *   "LIST" 回到了关注列表但没进房（交给主循环 enterFirstRoomFromList）
 *   ""     不是下播页，或没能退出去
 *
 * 防死循环：
 *   ① 关房只认「页面上写着的那个名字」，读不到名字就一间都不删；
 *   ② 60 秒内第 3 次遇到下播页 → 不再盲点卡片，数一下列表里的「正在直播」，
 *      一张都没有才收工（finishNoRooms），否则交回主循环；
 *   ③ 整条链路的每个出口都会把游标重置成「按真实标题读到的位置」，
 *      绝不留 curPos 指着旧的物理位置（否则下一次 travelToFast 的格数全错）。
 */
function escapeEndedPage(fromRoom, wantName, passDir, forcedWhy) {
    let res = _escapeEndedPageCore(fromRoom, wantName, passDir, forcedWhy);
    if (res === "LIST") noteScriptRoom("");
    else if (res === "OK") noteScriptRoom(readTitleNodeOnly() || curName);
    return res;
}

function _escapeEndedPageCore(fromRoom, wantName, passDir, forcedWhy) {
    if (!forcedWhy && !isEndedPage(true)) return "";
    act("ended", "下播页 → 滑过/重进", -1);
    // 【v33】正常单房下播处理，短暂屏蔽「列表自动重整」防多跑一趟全扫
    resyncSuppressUntil = Math.max(resyncSuppressUntil, Date.now() + Math.max(25000, cfgNum("endedReenterSec", 14, 6, 30) * 1000 + 8000));
    wasOnLiveList = false;
    _listTickerHits = 0;

    let nm0 = readEndedName();
    if (!forcedWhy) {
        pauseSleep(650);
        dropFrame();
        if (!isEndedPage(true)) return "";
    }

    lastEndedEscapeAt = Date.now();
    lastBackNavAt = Date.now();
    if (fromRoom && fromRoom.name) {
        log("（从「" + shortName(fromRoom.name) + "」滑到了下播页）");
    }

    let nm = nm0 || readEndedName();
    let dead = nm ? findRoomByName(nm) : null;
    if (dead) {
        log("⛔ 下播页：「" + dead.name + "」直播已结束 → 原位标「已下播」并尝试直接滑过");
        markRoomClosed(dead, "直播已结束", true);
    } else if (nm) {
        log("⛔ 下播页：「" + shortName(nm) + "」已下播（不在巡查表里）→ 尝试滑过/回列表");
        noteRecentClosedName(nm);
        addClosedBadge(nm, true);
    } else {
        log("⛔ 遇到下播页但没读出店名 → 尝试滑过/回列表（不删任何房）");
    }
    if (stopReason) return "LIST";
    if (wantName && dead && sameShop(wantName, dead.name)) wantName = "";

    // 【v36】优先在直播流内直接滑过下播卡（图6）：不退回关注列表、不打乱原 1~6 格序！
    let deadIdx = nm ? indexInOrder(nm) : (fromRoom ? indexInOrder(fromRoom.name) : curPos);
    let wantIdx = wantName ? indexInOrder(wantName) : -1;
    let slideD = (wantIdx !== -1 && deadIdx !== -1 && wantIdx !== deadIdx)
        ? (wantIdx > deadIdx ? 1 : -1)
        : ((deadIdx >= 0 && deadIdx === order.length - 1) ? -1 : ((passDir === -1 || passDir === 1) ? passDir : (dir || 1)));
    let tryDirs = [slideD, -slideD];
    for (let td = 0; td < tryDirs.length; td++) {
        let sd = tryDirs[td];
        swipeOnePct(sd, swipePctCfg());
        markNav();
        dropFrame();
        pauseSleep(random(700, 920));
        if (isLiveList() || feedUiHit(true)) break;
        if (!isEndedPage(true)) {
            let tPass = readTitle();
            if (tPass && (!nm || !sameShop(tPass, nm))) {
                let pi = indexInOrder(tPass);
                if (pi !== -1) curPos = pi;
                curName = tPass;
                endedStreak = 0;
                log("⏭ 已直接滑过下播房，当前在「" + shortName(tPass) + "」（原位已保留「已下播」）");
                return "OK";
            }
        }
    }

    let nowE = Date.now();
    if (nowE - endedStreakAt > 60000) endedStreak = 0;
    endedStreakAt = nowE;
    endedStreak++;

    if (!tapEndedCloseX()) {
        log("⚠ 下播页滑不过去且 X 点了没反应 → 改走通用自救（不盲点）");
        if (!recoverToLiveList("下播页退不出去")) return "";
    }
    pauseSleep(750);
    dropFrame();

    if (!isLiveList()) {
        for (let w = 0; w < 8; w++) {
            pauseSleep(300);
            if (isLiveList()) break;
        }
    }

    if (!isLiveList()) {
        if (!feedUiHit(true)) {
            let t = readTitle();
            if (t) {
                curName = t;
                curPos = indexInOrder(t);
                markNav();
                log("下播页退出后已在「" + shortName(t) + "」");
                return "OK";
            }
        }
        if (recoverToLiveList("下播页点 X 之后不在列表")) {
            if (!feedUiHit(true)) {
                let t2 = readTitle();
                if (t2) {
                    curName = t2;
                    curPos = indexInOrder(t2);
                    markNav();
                    log("下播页退出后已在「" + shortName(t2) + "」");
                    return "OK";
                }
            }
            if (isLiveList()) return "LIST";
        }
        return "";
    }

    if (endedStreak >= 3) {
        if (endedStreak >= 6) {
            log("⚠ 60 秒内 6 次进到下播页 → 判定列表里已没有可进的直播间，停止运行");
            finishNoRooms("关注列表里没有可进入的直播间");
            return "LIST";
        }
        let names = order.filter(function (nmX) {
            let rx = nmX ? findRoomByName(nmX) : null;
            return !rx || !rx.closed;
        }).slice(0, 4);
        for (let i = 0; i < names.length; i++) {
            if (!names[i]) continue;
            log("⚠ 第 " + endedStreak + " 次遇到下播页 → 改按房名从列表重进「" + shortName(names[i]) + "」");
            if (enterFromListByName(names[i], 10000)) {
                let tn = readTitle();
                curName = tn || names[i];
                curPos = indexInOrder(curName);
                markNav();
                log("已从列表进入「" + shortName(curName) + "」");
                return "OK";
            }
        }
        let nLive = countLiveCards(2);
        log("按房名也没找到（列表里正在直播 " + nLive + " 张卡）→ 交回调度");
        if (nLive === 0) finishNoRooms("关注列表里已没有正在直播的房间");
        return "LIST";
    }

    let budget = cfgNum("endedReenterSec", 14, 6, 30) * 1000;
    let entered = false;
    if (wantName && indexInOrder(wantName) !== -1) {
        log("从关注列表重进「" + shortName(wantName) + "」（最多找 " + Math.round(budget / 1000) + " 秒）");
        entered = enterFromListByName(wantName, budget);
    }
    if (!entered) entered = enterFirstLiveCard(nm);
    if (!entered) {
        let nLive2 = countLiveCards(2);
        log("列表里没点进任何直播间（正在直播 " + nLive2 + " 张卡）");
        if (nLive2 === 0) finishNoRooms("关注列表里已没有正在直播的房间");
        return "LIST";
    }

    let t3 = readTitle();
    curName = t3 || "";
    curPos = t3 ? indexInOrder(t3) : -1;
    markNav();
    log("已从关注列表进入" + (t3 ? "「" + shortName(t3) + "」" : "（店名还没渲染出来）"));
    return "OK";
}

/**
 * 【v9】关注列表里还有几间在直播。
 * 只数「正在直播 / 直播中」标签（每张直播卡片必有一个），滑 2 屏取最大值。
 * 抖音的空态文案（暂无直播 / 暂未开播）单独认，兜住「卡片还没渲染出来」。
 */
function countLiveCards(pages) {
    // 【v28】先按「卡片」数，不再数「正在直播」角标。
    //   实机列表（2 列卡片）上卡片没有角标，只有页头标题和「直播中」分组标题 ——
    //   v25 数角标最多数到 1~2，于是「列表里一张卡都没有」这个判断永远不成立，
    //   escapeEndedPage 的 6 次硬刹车也拦不住（它以为还有直播，其实只剩一堆下播卡）。
    try {
        let cs = scanListCards();
        let nCard = 0;
        for (let i = 0; i < cs.length; i++) {
            if (cs[i] && cs[i].text && cs[i].text.length >= 2 && !cs[i].ended) nCard++;
        }
        if (nCard > 0) return nCard;
    } catch (e) { }
    // 卡片一张都没读出来（列表还没渲染 / OCR 全失败）→ 退回原来的角标计数
    let n0 = Math.floor(H * 0.10);
    let h0 = Math.floor(H * 0.86);
    let best = 0;
    let moved = 0;
    let pg = pages || 2;
    for (let p = 0; p < pg; p++) {
        // 【v28】页头那个「正在直播」不是卡片（它在 0.08H 一带），必须排掉 ——
        //   v25 把它算进 n，列表空着也能数出 1 张，finishNoRooms 永远不触发。
        let n = 0;
        try {
            let nodes = textContains("正在直播").find();
            if (nodes) {
                for (let i = 0; i < nodes.length; i++) {
                    let b = null;
                    try { b = nodes[i].bounds(); } catch (e) { continue; }
                    if (b && b.top > H * 0.16) n++;
                }
            }
        } catch (e) { }
        let items = ocrRegion(0, n0, W, h0, 1.0);
        let ocrN = 0;
        for (let i = 0; i < items.length; i++) {
            let t = items[i].text || "";
            let iy = (items[i].y === undefined || items[i].y === null) ? 0 : items[i].y;
            if (iy <= H * 0.19) continue;                 // 页头/分组标题不算卡
            if (t.indexOf("正在直播") !== -1 || t.indexOf("直播中") !== -1) ocrN++;
        }
        if (ocrN > n) n = ocrN;
        if (n > best) best = n;
        if (best > 0) break;        // 已经数到了，不用再翻
        swipe(Math.floor(W * 0.5), Math.floor(H * 0.72), Math.floor(W * 0.5), Math.floor(H * 0.32), 620);
        moved++;
        pauseSleep(850);
    }
    // 滑过就把列表滑回顶部：不然下一次「点第一个卡片」会点到列表深处
    if (moved > 0) scrollListToTop();
    return best;
}

/**
 * 【v9】该收工了：关注列表里一间直播都没有。
 * 只负责「记原因 + 记下要回桌面」，真正的 break 和 home() 由主循环统一做 ——
 * 在阻塞函数（waitBagInRoom / lockUntilDraw）里直接切 App，会让后面半截逻辑
 * 对着桌面读屏，状态容易写脏。
 */
function finishNoRooms(why) {
    if (stopReason) return;
    stopReason = why || "直播间全部关闭";
    log("=== " + stopReason + "，结束运行 ===");
    updateFloaty("直播间全关");
    if (storage.get("noRoomHome", true)) pendingHome = true;
}

/**
 * 【v4】原地探测新袋。老袋刚开完奖还会残留 1~2 秒（只剩图标或 00:00），不能当新袋：
 *   新袋要么带倒计时（>=5 秒），要么下面写着「待参与」，要么等够 8 秒仍只有图标。
 * 返回福袋对象 = 找到了；返回 null = 还没出来。
 */
function newBagProbe(room, startAt, sawNoBag) {
    // 【v37/合】开奖后探测新袋：若节点/胶囊已明确读出 >=5s 新倒计时或待参与，视作确凿新袋；
    //   若仅命中色块且未带文字，则补读小窗或开窗验真。
    let b = findFudai(false, 0);
    if (!b) return null;
    if (b.remainSec > 0 && b.remainSec < 5) return null;
    if (!hasBagConfirmEvidence(b)) {
        let tgP = readTagNearIcon(b);
        if (tgP) {
            if (tgP.remainSec > 0 && tgP.remainSec < 5) return null;
            b.src = "icon+tag";
            b.tag = tgP.tag || b.tag;
            b.remainSec = tgP.remainSec || 0;
            b.state = tgP.state || "";
        } else if (b.y > H * C.iconYDeep) {
            return null;
        }
    }
    let waited = Date.now() - startAt;
    let fastNewText = ((b.remainSec >= 5 || b.state === "pending") && waited >= 900);
    if (!fastNewText && !(sawNoBag && waited >= 1200) && waited < 3200) return null;
    if (!stillInRoom(room, "新袋入账")) return null;
    if (hasBagConfirmEvidence(b)) {
        if (b.remainSec >= 1) { room.pillSec = b.remainSec; room.pillAt = Date.now(); }
        room.hasBag = true;
        room.bagSeenAt = Date.now();
        room.needTime = true;
        room.bagState = "SEEN";
        room.lastSeenAt = Date.now();
        log("[" + room.name + "] 发现新福袋(" + b.src + (b.remainSec >= 1 ? " " + fmtSec(b.remainSec) : "") +
            " x=" + Math.round(b.x / W * 100) + "%)，标记「有袋」并立即开窗读时间");
    } else {
        log("[" + room.name + "] 检测到疑似新袋轮廓(" + b.src + " x=" + Math.round(b.x / W * 100) + "%) → 先开窗验真");
    }
    return b;
}

/**
 * 【v34】开奖后新袋暂未出现时，判断是否还有比「滑走再滑回强刷本房」更优先的事。
 * 只在允许报名后离开（leaveAfterJoin）时让位：先去报未报的房/补齐未查房，25 秒后再回来抓新袋。
 */
function otherRoomNeedsWork(curRoom) {
    let now = Date.now();
    let rushLim = Math.max(cfgNum("rushDrawSec", 75, 20, 120) + 15, 90);
    let u = urgentDrawRoom(curRoom, rushLim);
    if (u) return shortName(u.room.name) + "即将进窗口/开奖";
    // 2房轮换且未报名新袋：若另一间目标房已有确定开奖时间且 <=120秒，或处于待查状态，不等长强刷
    let otherEar = earliestOtherActiveTarget(curRoom);
    if (otherEar && (otherEar.endAt - now) / 1000 <= 120) {
        return shortName(otherEar.name) + "剩" + fmtSec((otherEar.endAt - now) / 1000);
    }
    let tg = pickTimeGapRoom(curRoom);
    if (tg) return "待查(" + shortName(tg.name) + ")";
    if (!allTargetKeywordsMatched() && (patrolInitial || storage.get("autoDiscover", true)) &&
        now >= patrolRetryAt && !(patrolTailAt && now - patrolTailAt < 600000)) {
        return "目标未找齐";
    }
    return "";
}

function postDrawRefresh(room) {
    // 【v11】有待执行的手动指令 → 不在这里耗 15~18 秒，立刻交回主循环处理按钮。
    if (manualPending()) {
        log("[" + room.name + "] 收到手动指令（" + manualLabel(manualReq) + "），跳过开奖后等新袋");
        return false;
    }
    if (isLiveList()) {
        log("[" + room.name + "] 开奖后已回到列表页，跳过原地强刷");
        markNeedRevisit(room, "开奖后掉到列表页");
        return false;
    }
    // 【v9】同一间房强刷 2 次还不出新袋 → 停手。v8 没有上限，于是「等 18 秒 →
    //   假强刷 → 再等 18 秒」可以在这间房上无限循环，把整段时间烧光。
    //   注意 refreshCnt 在 resetRoomBag 里清零，所以新一袋开奖后会重新计数。
    if ((room.refreshCnt || 0) >= 2) {
        log("[" + room.name + "] 已经强刷 " + room.refreshCnt + " 次仍没新袋，先放下，45 秒后回访");
        markNeedRevisit(room, "多次强刷无新袋");
        return false;
    }
    // 【v8】入口先确认位置。主循环 3683 那条路径 room 一定是当前房，但
    //   stayOrLeave 里是阻塞结束后过来的，人可能已经手动切走了 ——
    //   这时候「原地等新袋」等的是别房的画面，扫到还会写进本房。
    if (!stillInRoom(room, "开奖后等新袋")) {
        markNeedRevisit(room, "位置被挪走，跳过原地等新袋");
        return false;
    }

    // 【关键】别的房间马上就要开奖、而且赶得上 → 不等新袋，立刻过去（等新袋会错过另一间）
    // 【v5】从 hasImminentDraw 换成 urgentDrawRoom：后者会算「剩余 - 路程」，
    //    赶不上的房不再白跑；赶得上的房（哪怕差 60 秒）立刻动身，比在原地磨蹭强。
    let urgentLim = Math.max(cfgNum("rushDrawSec", 75, 20, 120) + 10, 85);
    let urgent = urgentDrawRoom(room, urgentLim);
    if (urgent) {
        log("[" + room.name + "] " + shortName(urgent.room.name) + " 只剩 " +
            fmtSec(urgent.rem) + "，不等新袋，立刻赶过去");
        markNeedRevisit(room, "赶去另一间开奖");
        return false;
    }

    // ① 先把残留的结果/券弹窗关干净：券弹窗不会自己消失、滑动也带不走，
    //    留着它会把下面的新袋整块挡住（实拍里 80 元券弹窗就是这样）。
    try {
        if (popupStillOpen(true)) {
            log("[" + room.name + "] 先关掉残留的结果/券弹窗");
            closePopupSmart(false, true);
            pauseSleep(400);
        }
    } catch (e) { }

    // ② 【v4 主路径】原地等新袋：新袋就在原位重新渲染（袋身坐标不变），
    //    实测几秒内就出来。以前无条件滑走再滑回，一来一回白烧 25~30 秒。
    let inPlace = cfgNum("newBagWaitSec", 15, 5, 60) * 1000;
    let start = Date.now();
    let guardAt = 0;
    let sawNoBag = !findBagIcon(0);
    while (Date.now() - start < inPlace) {
        waitIfPaused();
        if (Date.now() - guardAt > 3000) {
            guardAt = Date.now();
            if (isEndedPageFast()) {
                log("[" + room.name + "] 开奖后主播下播 → 回关注列表重进");
                escapeEndedPage(room, "");
                return false;
            }
            if (!stillInRoom(room, "原地等新袋")) {
                markNeedRevisit(room, "等新袋时位置被挪走");
                return false;
            }
        }
        let u2 = urgentDrawRoom(room, Math.max(cfgNum("rushDrawSec", 75, 20, 120) + 10, 85));
        if (u2) {
            log("[" + room.name + "] " + shortName(u2.room.name) + " 即将开奖，停止原地等新袋");
            markNeedRevisit(room, "赶去另一间开奖");
            return false;
        }
        if (!sawNoBag && !findBagIcon(0)) sawNoBag = true;
        if (newBagProbe(room, start, sawNoBag)) return true;
        pauseSleep(550);
    }
    // 临滑走强刷前最后再查一次（防新袋刚在最后一秒渲染出来）
    if (newBagProbe(room, start, true)) return true;

    // 【v34】开奖后原地没等出新袋 → 先看有没有其它更急着去报名 / 待查时间 / 还没找齐的房！
    //   因为一个新福袋从开出到开奖至少 5 分钟，有别的房未报时立刻去报，比盲目滑走再滑回强刷省时得多；
    //   只有没有其它待办房间时才上/下滑一下强刷本房。
    let deferWhy = otherRoomNeedsWork(room);
    if (deferWhy) {
        log("[" + room.name + "] 新福袋暂未出，检测到" + deferWhy + " → 先挂待回访去处理其它房（省去强刷滑回）");
        markNeedRevisit(room, deferWhy, 25000);
        return false;
    }

    // ③ 原地等不到且无其它待办房 → 滑走再滑回，逼它重新渲染
    // 【v9】改用边界感知强刷：v8 固定下滑，在关注流最后一间压根翻不动页，
    //   却照样 return true 当成「强刷成功」，于是一个像素没动、白等一轮。
    room.refreshCnt = (room.refreshCnt || 0) + 1;
    log("[" + room.name + "] 原地等了 " + Math.round(inPlace / 1000) + " 秒没出新袋，" +
        (room.tailAt ? "上滑" : "滑走") + "再滑回强刷（第 " + room.refreshCnt + " 次）");
    let fl = slideAwayAndBack(room);
    if (fl === "NOMOVE") {
        // 只剩这一间、手势也冲不出关注流：不是房间有问题，是物理上滑不动。
        // 不能死等，也不能标成「没袋」—— 挂回访，让主循环去干别的（点赞/查时间）。
        log("[" + room.name + "] 上下都滑不动（可能只剩这一间），本房强刷不了，交给主循环");
        markNeedRevisit(room, "边界强刷滑不动");
        return false;
    }
    if (fl !== "OK") {
        markNeedRevisit(room, "强刷后没回到本房");
        return false;
    }

    // 【v7】滑回来画面要重渲染，实测 12~15 秒才出袋，等待下限给 16 秒
    let maxWait = cfgNum("newBagWaitSec", 18, 5, 60) * 1000;
    if (maxWait < 16000) maxWait = 16000;
    let start2 = Date.now();
    let guardAt2 = 0;
    while (Date.now() - start2 < maxWait) {
        waitIfPaused();
        if (Date.now() - guardAt2 > 3000) {
            guardAt2 = Date.now();
            if (!stillInRoom(room, "强刷后等新袋")) {
                markNeedRevisit(room, "等新袋时位置被挪走");
                return false;
            }
        }
        let u3 = urgentDrawRoom(room, 70);
        if (u3) {
            log("[" + room.name + "] " + shortName(u3.room.name) + " 即将开奖，停止等新袋");
            markNeedRevisit(room, "赶去另一间开奖");
            return false;
        }
        if (newBagProbe(room, start2, true)) return true;
        pauseSleep(850);
    }
    markNeedRevisit(room, "等了 " + Math.round(maxWait / 1000) + " 秒新袋没出现");
    log("[" + room.name + "] 新福袋暂未出现，已挂「待回访」");
    return false;
}

// -------------------- 拟人点赞 --------------------

function humanLike() {
    if (!storage.get("randomLike", true)) return;
    let now = Date.now();
    if (now < likeSkipUntil) return;

    // 【v3-① 宏观节奏】真人看直播很少主动点赞，先决定「这一轮到底点不点」：
    //   5%  概率 → 静默 3~5 分钟（看入神了 / 在忙别的）
    //   25% 概率 → 静默 20~60 秒（在看，手没动）
    // 旧版是「每 9 秒几乎必点一轮连点」，点屏占空比 50~60%、一小时 6000~7000 下，
    // 这种频率本身就是「刷赞」风控最典型的特征，微观抖动再像也没用。
    let r0 = random(1, 100);
    if (r0 <= 5) { likeSkipUntil = now + random(180000, 300000); return; }
    if (r0 <= 30) { likeSkipUntil = now + random(20000, 60000); return; }

    // 两轮之间至少 20~55 秒（旧版 9 秒太密）
    if (now - lastLikeAt < random(20000, 55000)) return;

    // 弹窗打开 / 马上开奖时不点
    try { if (textContains("一键发表评论").findOne(20)) return; } catch (e) { }
    let cr = curName ? findRoomByName(curName) : null;
    if (cr && cr.endAt > 0 && cr.endAt - Date.now() < 6000) return;

    // 【v3-② 小时上限】超过上限只「偶尔点一两下」示意，不再连点
    likeBursts = likeBursts.filter(function (t) { return now - t < 3600000; });
    let capH = cfgNum("likePerHour", 45, 5, 200);
    let capped = likeBursts.length >= capH;

    lastLikeAt = now;
    likeBursts.push(now);

    // 【v3-③ 数量分布】真人绝大多数时候只点 1~3 下，兴奋了才连点：
    //   70% → 1~3 下；25% → 5~12 下；5% → 界面上设的「兴奋时连点」次数。
    let nMin = cfgNum("likeMin", 10, 2, 60);
    let nMax = cfgNum("likeMax", 30, nMin, 80);
    if (nMin > nMax) { let t = nMin; nMin = nMax; nMax = t; }
    let n;
    let r1 = random(1, 100);
    if (capped) n = random(1, 2);
    else if (r1 <= 70) n = random(1, 3);
    else if (r1 <= 95) n = random(5, 12);
    else n = random(nMin, nMax);

    // 【v3-④ 拇指锚点】不再每轮回到随机中心：真人的手大体停在一个位置，
    // 只会顺着一个方向慢慢挪（这里每轮挪 4~14px，20% 概率反向）。
    if (!likeAnchor) {
        likeAnchor = {
            x: Math.floor(W * random(36, 48) / 100),
            y: Math.floor(H * random(38, 50) / 100),
            dir: random(0, 1) === 0 ? 1 : -1
        };
    }
    if (random(1, 100) <= 20) likeAnchor.dir = -likeAnchor.dir;
    likeAnchor.x = Math.max(Math.floor(W * 0.28), Math.min(Math.floor(W * 0.56),
        likeAnchor.x + likeAnchor.dir * random(4, 14)));
    likeAnchor.y = Math.max(Math.floor(H * 0.36), Math.min(Math.floor(H * 0.56),
        likeAnchor.y + random(-8, 8)));

    let baseX = likeAnchor.x, baseY = likeAnchor.y;
    let sweepX = likeAnchor.dir * random(1, 3);   // 一轮之内手指还有轻微横向方向
    let bigGapAt = random(3, 6);
    let cx = baseX, cy = baseY;
    for (let i = 0; i < n; i++) {
        waitIfPaused();

        // 【节奏抖动】主 110~260ms；每 3~6 下插 300~700ms；8% 长停 0.9~1.8s；
        // 3% 连击 55~90ms（手抖快两下）。
        let gap;
        let r100 = random(1, 100);
        if (r100 <= 3) gap = random(55, 90);
        else if (r100 <= 11) gap = random(900, 1800);
        else if (i > 0 && i % bigGapAt === 0) gap = random(300, 700);
        else gap = random(110, 260);

        // 【位置漂移】每下在锚点 ±24px 内游走，且带方向（不是各向同性的随机抖）
        cx = Math.max(baseX - 24, Math.min(baseX + 24, cx + sweepX * random(1, 6) + random(-5, 5)));
        cy = Math.max(baseY - 28, Math.min(baseY + 28, cy + random(-10, 10)));
        try { press(cx, cy, random(28, 78)); } catch (e) { }
        // 【v13】把间隔换成可打断的：人一按浮窗，立刻停手，别再占着屏幕连点。
        //   点赞是纯装饰，提前收手没有任何后果（next 轮 lastLikeAt 已经更新过）。
        pauseSleepManual(gap);
        if (manualPending()) break;
    }
    pauseSleepManual(random(500, 1100));
}

// ==================== 12.8 【v11】浮窗手动干预 ====================
/**
 * 「上 / 下 / 验 / 自」四个按钮的语义：
 *   上  —— 往上翻一格（上一个直播间）
 *   下  —— 往下翻一格（下一个直播间）
 *   验  —— 在当前房点开福袋弹窗，用弹窗里的「XX:XX 后开奖」校正时间
 *   自  —— 按当前记录的时间，自动去「最早开奖」的那间（v12 新增）
 *   序  —— 保留已报名/倒计时状态，从头重扫物理房间顺序并剔除已关房（v33 新增）
 *
 * 为什么按钮不能自己动：这跟 v8 修的跨房串读是同一个坑。浮窗点击回调在 UI 线程，
 * 主循环在工作线程；两边同时 swipe()，手势会互相打断，readTitle 读到中间态，
 * 于是「读的是 A 房画面、写的是 B 房状态」。所以按钮只写一个请求，
 * 由主循环在检查点执行 —— 单线程串行，和自动流程共用同一套位置校验。
 */

function manualLabel(cmd) {
    if (cmd === "prev") return "上一个";
    if (cmd === "next") return "下一个";
    if (cmd === "verify") return "校时";
    if (cmd === "auto") return "最早房";
    if (cmd === "resync") return "重整顺序";
    if (cmd === "select") return "设目标";
    return "无";
}

function manualPending() { return manualReq !== ""; }

function requestManual(cmd) {
    if (!isRunning) { toast("脚本还没开始运行"); return; }
    // 暂停时按钮仍然可用：点它 = 恢复运行 + 立刻执行（不然要先点「继续」，很别扭）
    if (isPaused) {
        isPaused = false;
        syncPauseBtn();
        toast("已恢复运行，执行：" + manualLabel(cmd));
    }
    manualReq = cmd;
    manualReqAt = Date.now();
    lastFloatyStatus = "手动:" + manualLabel(cmd) + "…";
    toast("手动：" + manualLabel(cmd));
}

function syncPauseBtn() {
    try {
        if (!floatWindow || !floatWindow.fwPauseBtn) return;
        floatWindow.fwPauseBtn.setText(isPaused ? "继续" : "暂停");
        // 【v28】底栏改为计数，暂停状态由动作行表达（底栏交给 renderFloaty 统一算）
        act("pause", isPaused ? "已暂停" : "已继续运行", isPaused ? -1 : 1);
    } catch (e) { }
}

/**
 * 手动切一格。只看物理相邻，不按 order 索引去 travelTo ——
 * 人点「上一个」的意思就是「翻回上一屏那个」，不是「按我记的顺序跳」。
 */
function doManualNav(dirn) {
    let dirTxt = dirn > 0 ? "下一个" : "上一个";
    manualBusy = true;
    try {
        monthPayGuard(0);
        let before = readTitle() || curName;
        let name = slideOne(dirn);
        // 手势被弹窗吃掉 / 翻页动画没结束 → 再给两次读的机会
        for (let i = 0; i < 2; i++) {
            if (name && (!before || !sameShop(name, before))) break;
            pauseSleep(650);
            name = readTitle();
        }
        if (!name) {
            log("[手动] 切" + dirTxt + "：滑完读不到店名，交给主循环重新对齐");
            updateFloaty("手动:" + dirTxt + "失败");
            toast("读不到店名，稍后自动重试");
            manualHoldUntil = Date.now() + 6000;
            return false;
        }
        if (before && sameShop(name, before)) {
            log("[手动] 切" + dirTxt + "：翻不动页，已经是关注流的" +
                (dirn > 0 ? "最后一间" : "第一间") + "（" + name + "）");
            updateFloaty("已到边界:" + shortName(name));
            toast(dirn > 0 ? "已经是最后一个直播间" : "已经是第一个直播间");
            manualHoldUntil = Date.now() + 8000;
            return false;
        }
        if (indexInOrder(name) === -1) syncOrder(name, dirn);
        else setCursor(name);
        let r = getOrCreateRoom(name, curPos);
        if (r) {
            // 手动切过去的房：解掉「刚看过/刚确认没袋」的冷却，主循环落地就能重新等袋
            r.lastCheckedAt = 0;
            if (r.bagState === "NONE") r.bagState = "UNKNOWN";
            r.noneUntil = 0;
            r.navFailUntil = 0;
        }
        manualHoldUntil = Date.now() + cfgNum("manualHoldSec", 30, 10, 120) * 1000;
        noteScriptRoom(name);
        log("[手动] 已切到" + dirTxt + "：" + name + "（" +
            Math.round((manualHoldUntil - Date.now()) / 1000) + " 秒内不主动离开本房）");
        updateFloaty("手动:" + shortName(name));
        return true;
    } finally {
        manualBusy = false;
    }
}

/**
 * 【v43-1分钟-合】零 OCR 优先检查画面上是否已经由用户手动打开了福袋弹窗：
 *   1) 先查无障碍福袋弹窗节点（<=0.30H以下）和底部红按钮色带（~10ms 零 OCR）；
 *   2) 若都没命中且直播底栏「说点什么」可见 → 立刻认定未开弹窗并返回 null（零 OCR）；
 *   3) 仅当确实命中弹窗或底栏不可见时，才跑一次 readPopupDetail(0) 读取详情（不连跑两次 0.67H OCR）。
 */
function detectManuallyOpenedFudaiPopup(fastUser) {
    let nodeCue = hasFudaiPopupNodeQuick();
    let bandCue = !!findJoinButtonByBand();
    if (!nodeCue && !bandCue && hasLiveInputQuick()) return null;
    if (fastUser && !nodeCue && !bandCue) {
        // 即使输入框节点临时被遮挡，再做 0.33~0.48H 窄带快速核实，避免无弹窗时扫整屏弹幕 OCR
        let hasHdr = false;
        try {
            let hdr = ocrRegion(0, Math.floor(H * 0.33), W, Math.floor(H * 0.15), 1.0);
            for (let i = 0; i < hdr.length; i++) {
                let t = hdr[i].text || "";
                if (t.indexOf("超级福袋") !== -1 || t.indexOf("福袋奖品") !== -1 ||
                    t.indexOf("完成任务") !== -1 || t.indexOf("开奖结束") !== -1 || t.indexOf("本场已结束") !== -1) {
                    hasHdr = true;
                    break;
                }
            }
        } catch (e) { }
        if (!hasHdr) return null;
    }
    let d = readPopupDetail(0);
    if (!d || isDrawEndedPopup(d)) return null;
    let full = String(d.full || "");
    let strongFudaiCue = !!(d.isFudai || d.hasCommentBtn || d.minSec > 0 ||
        full.indexOf("超级福袋") !== -1 || full.indexOf("福袋奖品") !== -1 ||
        full.indexOf("请勿离开直播间") !== -1 || full.indexOf("任务已完成") !== -1);
    if (!strongFudaiCue) return null;
    if (!nodeCue && !bandCue && hasLiveRoomMarkersInText(full)) return null;
    d._hadNodeOrBandCue = !!(nodeCue || bandCue);
    return d;
}

/**
 * 【v43-1分钟-合】手动开窗点「验」后的零 OCR 轻量等待：
 *   监测用户关弹窗、切房或刚点击报名变为「任务已完成/等待开奖」，不触发 0.67H 全屏 OCR。
 */
function waitManualPopupDismissed(room, hadNodeOrBandCue, maxWaitMs) {
    let t0 = Date.now();
    let limit = maxWaitMs || 2000;
    while (Date.now() - t0 < limit) {
        waitIfPaused();
        if (!isRunning || manualPending() || !isDouyinForeground()) return { dismissed: false, aborted: true };
        if (room && room.endAt > 0 && (room.endAt - Date.now()) <= 8000) return { dismissed: false, urgent: true };
        let nt = readTitleNodeOnly();
        if (nt && room && !sameShop(nt, room.name)) return { dismissed: false, moved: true };
        try {
            let doneNode = textContains("任务已完成").boundsInside(0, Math.floor(H * 0.40), W, Math.floor(H * 0.96)).findOnce() ||
                textContains("等待开奖").boundsInside(0, Math.floor(H * 0.35), W, Math.floor(H * 0.80)).findOnce();
            if (doneNode && !findJoinButtonByBand()) {
                return { dismissed: false, joinedNow: true };
            }
        } catch (e) { }
        let stillOpen = (hasFudaiPopupNodeQuick() || !!findJoinButtonByBand());
        if (!stillOpen && (hadNodeOrBandCue ? true : hasLiveInputQuick())) {
            pauseSleep(200);
            if (!hasFudaiPopupNodeQuick() && !findJoinButtonByBand()) return { dismissed: true };
        }
        pauseSleep(180);
    }
    return { dismissed: false, timeout: true };
}

/**
 * 手动校时（v43-1分钟-合 极速双路径版）：
 *   1) 弹窗已手动打开：原位读时并同步真实状态；已报名则短暂等待后自动关窗回主循环，
 *      未报名不再虚标「已报名」，短暂让路 1.6s 后按窗口自动报名或关窗交回主循环；
 *   2) 弹窗未打开：跳过点前冗余 OCR，像素命中袋身即快点快读，到达报名窗口可直接顺手报名，
 *      否则迅速校时关窗并立即交回主循环调度。
 */
function doManualVerify(room, opts) {
    let fromUser = !!(opts && opts.fromUser);
    manualBusy = true;
    try {
        if (!room) { toast("还没读到店名，稍后再试"); return false; }
        if (!isDouyinForeground()) { toast("当前不在抖音"); return false; }
        if (!stillInRoom(room, "手动校时")) {
            toast("已不在「" + shortName(room.name) + "」");
            return false;
        }
        log("[手动] 校时开始：" + room.name);
        updateFloaty("手动校时…");
        dropFrame();

        // 路径 1：用户已经手动打开了福袋弹窗
        let preOpened = detectManuallyOpenedFudaiPopup(fromUser);
        if (preOpened) {
            let wasJoinedBefore = !!room.isJoined;
            let oldEndAtBefore = room.endAt || 0;
            let alreadyJoinedNow = !!(preOpened.joinedStrong || (preOpened.joined && !hasRedJoinButton(preOpened)));
            let ttM = readPopupTimeRetry(room, null, preOpened);
            let dM = ttM.d || preOpened;
            if (ttM.sec > 0) {
                applyPopupTime(room, ttM.sec);
            }
            room.hasBag = true;
            room.bagSeenAt = Date.now();
            room.lastManualVerifyAt = Date.now();
            room.bagState = "SEEN";
            room.lastSeenAt = Date.now();
            room.needTime = !(room.endAt > Date.now() + 3000);
            room.needFanClub = false;
            room.prizeOK = true;
            if (!room.prizeText || room.prizeText === "未知") {
                room.prizeText = (dM.prizeText || (alreadyJoinedNow ? "已报名" : "手动校时")).slice(0, 24);
            }

            let hasM = room.endAt > Date.now() + 3000;
            let remStrM = hasM ? fmtSec((room.endAt - Date.now()) / 1000) : "未读出";

            if (alreadyJoinedNow) {
                room.isJoined = true;
                room.joinedAt = room.joinedAt || Date.now();
                room.joinWeak = false;
                room.joinProof = "strong";
                room.joinFailedAt = 0;
                room.nextJoinTryAt = 0;
                if (room.endAtSrc === "popup") markRoomBagVerified(room);
                let sameJoinedDrift = (wasJoinedBefore && oldEndAtBefore > 0 &&
                    room.endAt > 0 && Math.abs(room.endAt - oldEndAtBefore) < 120000);
                if (sameJoinedDrift) {
                    let kCur = currentRoomBagKey(room);
                    if (kCur) room.countedBagKey = kCur;
                } else {
                    countJoinOnce(room, "手动开窗校时：已报名");
                }
                act("verify", (hasM ? remStrM : "未读时") + "·已报", hasM ? 1 : 0);
                try { renderFloaty(false); } catch (eF) { }
                updateFloaty("已报 " + shortName(room.name) + (hasM ? " " + remStrM : ""));
                log("[手动] 开窗校时完成（已报名）：" + room.name + " 剩 " + remStrM);
                toast(hasM ? ("已校时 " + remStrM + "｜已报名") : "未读出时间｜已报名");

                let wDone = waitManualPopupDismissed(room, !!preOpened._hadNodeOrBandCue, fromUser ? 320 : 12000);
                if (fromUser && !wDone.dismissed && !wDone.aborted && !wDone.moved) {
                    closePopup();
                }
                return hasM;
            }

            // 未报名状态（红按钮仍在）：绝不虚标已报名
            room.isJoined = false;
            room.joinedAt = 0;
            room.joinWeak = false;
            room.joinProof = "";
            room.verifiedBagKey = "";
            act("verify", (hasM ? remStrM : "未读时") + "·未报", hasM ? 1 : 0);
            try { renderFloaty(false); } catch (eF2) { }
            updateFloaty("未报 " + shortName(room.name) + (hasM ? " " + remStrM : ""));
            log("[手动] 开窗校时完成（未报名）：" + room.name + " 剩 " + remStrM);
            toast(hasM ? ("已校时 " + remStrM + "｜未报名") : "未读出时间｜未报名");

            let wOpen = waitManualPopupDismissed(room, !!preOpened._hadNodeOrBandCue, fromUser ? 1600 : 12000);
            if (wOpen.joinedNow) {
                room.isJoined = true;
                room.joinedAt = Date.now();
                room.joinWeak = false;
                room.joinProof = "strong";
                if (room.endAtSrc === "popup") markRoomBagVerified(room);
                countJoinOnce(room, "手动开窗校时期间完成报名");
                toast("已确认报名 " + (hasM ? remStrM : ""));
                updateFloaty("已报 " + shortName(room.name) + (hasM ? " " + remStrM : ""));
                if (fromUser) closePopup();
                return hasM;
            }
            if (fromUser && !wOpen.dismissed && !wOpen.aborted && !wOpen.moved) {
                let rushSecV = cfgNum("rushDrawSec", 75, 20, 120);
                let inWinNow = isTargetSlot(room) && !room.closed && !joinBlocked(room, Date.now()) &&
                    !urgentDrawRoom(room, rushSecV) &&
                    (storage.get("immediateJoin", false) || (room.endAt > Date.now() && ((room.endAt - Date.now()) / 1000) <= (joinWindowOf(room) + 3)));
                if (inWinNow) {
                    log("[手动] 开窗校时已在报名窗口内 → 直接顺手报名");
                    let okJ0 = joinFlow(room, null, dM);
                    if (okJ0) {
                        let rNow = room.endAt > Date.now() + 3000 ? fmtSec((room.endAt - Date.now()) / 1000) : remStrM;
                        toast("已校时并报名 " + rNow);
                    } else if (hasFudaiPopupNodeQuick() || findJoinButtonByBand()) {
                        closePopup();
                    }
                } else {
                    closePopup();
                }
            }
            return hasM;
        }

        // 路径 2：弹窗未开 → 人点「验」直跳重 OCR 守卫，直接像素找袋开窗
        if (!fromUser || !hasLiveInputQuick()) {
            monthPayGuard(0);
        }
        let b = findBagIcon(0);
        if (!b) b = findFudai(false, 0);
        if (!b) b = waitBagFast();
        if (!b) {
            let sinceNav = lastNavAt ? Math.round((Date.now() - lastNavAt) / 1000) : -1;
            log("[手动] 校时：等了 " + cfgNum("verifyBagWaitMs", 1500, 800, 4000) + "ms 还没扫到福袋" +
                (sinceNav >= 0 ? "（换房才 " + sinceNav + " 秒，袋通常要 12~15 秒才渲染）" : ""));
            if ((!fromUser && popupStillOpen()) || hasFudaiPopupNodeQuick() || monthPayNodeHit()) {
                log("[手动] 校时：屏幕上有弹窗压着，先关掉再扫一次");
                closePopupSmart(false);
                pauseSleep(320);
                dropFrame();
                b = findBagIcon(0);
            }
            if (!b) {
                toast("袋还没出来，稍后再点一次");
                updateFloaty("没扫到福袋:" + shortName(room.name));
                return false;
            }
        }
        room.forceVerify = true;
        room.lastTimeTryAt = 0;
        room.lastPillConfirmAt = 0;
        let ok = false;
        let canAutoJoinOnVerify = !!(fromUser && isTargetSlot(room) && !room.closed);
        let prizeOpts = {
            keepOpenForJoin: canAutoJoinOnVerify,
            openOpts: { skipPreGuard: fromUser, fastWait: fromUser }
        };
        try {
            ok = judgeRoomPrize(room, b, prizeOpts);
        } finally {
            room.forceVerify = false;
        }
        room.lastManualVerifyAt = Date.now();
        let has = room.endAt > Date.now() + 3000;
        if (prizeOpts.keptDetail) {
            let urgentAfter = urgentDrawRoom(room, cfgNum("rushDrawSec", 75, 20, 120));
            if (!urgentAfter) {
                log("[手动] 校时后已在报名窗口内且本房无需让路 → 直接沿用弹窗报名");
                let okKJ = joinFlow(room, b, prizeOpts.keptDetail);
                if (!okKJ) {
                    closePopup();
                    room.nextJoinTryAt = Date.now() + 25000;
                }
            } else {
                closePopup();
            }
        }
        has = room.endAt > Date.now() + 3000;
        if (has) {
            let remStr = fmtSec((room.endAt - Date.now()) / 1000);
            log("[手动] 校时完成：" + room.name + " 剩 " + remStr +
                "（来源 " + (room.endAtSrc || "胶囊") + "）" + (room.isJoined ? "｜已报名" : "｜未报名"));
            toast("已校时 " + remStr + (room.isJoined ? "｜已报名" : "｜未报名"));
            updateFloaty("已校时 " + shortName(room.name) + " " + remStr);
        } else {
            log("[手动] 校时：弹窗里没读到开奖时间");
            toast("弹窗里没读到时间");
            updateFloaty("校时失败 " + shortName(room.name));
        }
        return ok;
    } finally {
        manualBusy = false;
    }
}

/**
 * 【v12】手动「自」：按当前记录的开奖时间，自动去最早开奖的那间。
 *
 * 用途是「一句话回到该待的地方」：
 *   - 手动用「验」改过某间的时间之后，让脚本按新时间重新选房；
 *   - 人在外面翻来翻去，忘了该守哪一间。
 *
 * 选房规则和调度器 ③「去最早开奖的房」保持一致：跳过已关闭、已判非目标、已过点、
 * 没有时间的房；本房已经是最早的就不折腾，原地校时。
 * 落地后如果这间的时间只是胶囊粗估（endAtSrc!=="popup"），顺手校一次 ——
 * 但剩余 ≤60 秒时不校，别为了读一次时间错过开奖。
 */
function doManualAuto() {
    manualBusy = true;
    try {
        if (!isDouyinForeground()) { toast("当前不在抖音"); return false; }
        monthPayGuard(0);
        let now = Date.now();
        // 【必须全局比，不能先排除本房】先排除本房再在「别的房」里挑最早，会得到
        //   「别的房里最早的那间」，它可能比本房晚得多 —— 那就成了「本房明明最早，
        //   却还跑一趟更晚的房」。所以先算全局最早，再判它是不是本房。
        let best = null;
        for (let i = 0; i < rooms.length; i++) {
            let r = rooms[i];
            if (!isActiveTarget(r)) continue;
            if (r.prizeOK === false) continue;
            if (!(r.endAt > now + 3000)) continue;
            if (!best || r.endAt < best.endAt) best = r;
        }

        // 一间有时间都没有 → 什么都别动，让人先点「验」
        if (!best) {
            log("[手动] 自动选房：还没有任何房间的开奖时间（先点「验」读一次）");
            updateFloaty("无时间可排");
            toast("还没有时间，先点「验」");
            return false;
        }

        // 本房就是全局最早 → 不折腾，原地校时（剩余太短就不校）
        if (curName && sameShop(best.name, curName)) {
            let leftSec = Math.round((best.endAt - now) / 1000);
            log("[手动] 自动选房：本房就是最早开奖（剩 " + fmtSec(leftSec) + "），原地校时");
            updateFloaty("本房最早 " + fmtSec(leftSec));
            toast("本房就是最早开奖");
            if (leftSec > 60) doManualVerify(best);
            manualHoldUntil = Date.now() + cfgNum("manualHoldSec", 30, 10, 120) * 1000;
            return true;
        }

        let leftBest = Math.round((best.endAt - now) / 1000);
        log("[手动] 自动选房：去 " + best.name + "（剩 " + fmtSec(leftBest) + "），开始转场");
        updateFloaty("自动:" + shortName(best.name));
        let ok = travelTo(best.name);
        if (!ok) {
            // 转场失败别硬撑：留一句明确原因，8 秒值守后交还调度器，避免又被立刻拉走
            log("[手动] 自动选房：没走到 " + best.name + "（转场失败）");
            updateFloaty("自动前往失败");
            toast("没走到「" + shortName(best.name) + "」");
            manualHoldUntil = Date.now() + 8000;
            return false;
        }

        // 落地清冷却：手动过来的房，落地就能重新等袋（和「上/下」一致）
        let r2 = getOrCreateRoom(best.name, curPos);
        if (r2) {
            r2.lastCheckedAt = 0;
            if (r2.bagState === "NONE") r2.bagState = "UNKNOWN";
            r2.noneUntil = 0;
            r2.navFailUntil = 0;
        }
        manualHoldUntil = Date.now() + cfgNum("manualHoldSec", 30, 10, 120) * 1000;
        let left2 = Math.round((best.endAt - Date.now()) / 1000);
        log("[手动] 已到最早开奖房：" + best.name + " 剩 " + fmtSec(left2) + "（" +
            Math.round((manualHoldUntil - Date.now()) / 1000) + " 秒内不主动离开）");
        updateFloaty("已到最早:" + shortName(best.name) + " " + fmtSec(left2));

        // 时间是胶囊粗估 → 顺手校一次（剩余太短就不校，别为读时间错过开奖）
        if (left2 > 60 && best.endAtSrc !== "popup") {
            log("[手动] 自动选房：这间的时间是胶囊粗估，顺手校一次");
            doManualVerify(best, { fromUser: false });
            manualHoldUntil = Math.max(manualHoldUntil, Date.now() + cfgNum("verifyHoldSec", 0, 0, 30) * 1000);
        }
        return true;
    } finally {
        manualBusy = false;
    }
}


/**
 * 【1分钟版】手动「选」：在当前直播间切换「目标守候 / 路过忽略」状态。
 * 已有满额目标时，自动顶替掉未报名且最早加入/非固定保护的那一间。
 */
function doManualSelect() {
    manualBusy = true;
    try {
        if (!isDouyinForeground()) { toast("当前不在抖音"); return false; }
        if (isLiveList() || feedUiHit(true)) { toast("请先进直播间再点「选」"); return false; }
        let here = readTitle() || readTitleLoose();
        if (!here) { toast("没读到当前店名，稍后再试"); return false; }

        if (indexInOrder(here) === -1) syncOrder(here, dir, false);
        else setCursor(here);
        let r = getOrCreateRoom(here, curPos);
        if (!r) { toast("当前页无法设为目标"); return false; }
        noteScriptRoom(r.name);

        if (isTargetSlot(r) && !r.closed) {
            r.isTarget = false;
            r.manualTarget = false;
            r.manualExclude = true;
            r.pinnedTarget = false;
            log("[手动] 已将「" + r.name + "」移出目标（现活跃目标 " + activeTargetCount() + " 间）");
            toast("已移出目标：" + shortName(r.name));
            act("select", "移出 " + shortName(r.name), -1);
            try { renderFloaty(false); } catch (e) { }
            return true;
        }

        let cap = maxTargetCount();
        let replacedName = "";
        while (activeTargetCount() >= cap) {
            let actList = activeTargetRooms();
            let victim = null;
            let bestPri = -1e9;
            for (let i = 0; i < actList.length; i++) {
                let c = actList[i];
                if (sameShop(c.name, r.name)) continue;
                let pri = 0;
                if (!c.isJoined) pri += 100000;
                if (!c.pinnedTarget && !c.manualSelectAt) pri += 10000;
                else if (!c.manualSelectAt) pri += 5000;
                pri += (Date.now() - (c.manualSelectAt || 0)) / 1000;
                if (pri > bestPri) { bestPri = pri; victim = c; }
            }
            if (!victim) break;
            victim.isTarget = false;
            victim.manualTarget = false;
            victim.manualExclude = true;
            victim.pinnedTarget = false;
            replacedName = victim.name;
            log("[手动] 目标已满 " + cap + " 间，用「" + r.name + "」替换「" + victim.name + "」");
        }

        r.closed = false;
        r.isTarget = true;
        r.manualTarget = true;
        r.manualExclude = false;
        r.pinnedTarget = true;
        r.manualSelectAt = Date.now();
        r.lastCheckedAt = 0;
        r.noneUntil = 0;
        r.navFailUntil = 0;
        if (r.bagState === "NONE") r.bagState = "UNKNOWN";
        manualHoldUntil = Date.now() + 8000;
        let tip = "设为目标:" + shortName(r.name) + (replacedName ? "(替" + shortName(replacedName) + ")" : "");
        log("[手动] " + tip);
        toast(tip);
        act("select", tip, 1);
        try { renderFloaty(false); } catch (e) { }
        return true;
    } finally {
        manualBusy = false;
    }
}

// ==================== 13. 悬浮窗 ====================

let lastFloatyStatus = "巡查中";
let tickerOn = false;

// 【v28】浮窗「动作行」：脚本此刻在做哪一步、做了多久、成没成。
//   ok: 0=进行中（黄） 1=成功（绿） -1=失败（红）
//   为什么单独做一行：原来底栏只有「已抢:5 | 某个笼统状态」，
//   报名那 1~2 秒里脚本连着做 5 件事（开袋→读时→点按钮→回读→关窗），
//   出问题时完全看不出卡在哪一步、是不是点了。
let actCur = { code: "", text: "", at: 0, ok: 0, endAt: 0 };
let actLastRender = 0;

// 颜色字符串 → Java int（不依赖 colors.parseColor：Rhino 各版本都有它，但签名不稳）
function actColorInt(hex) {
    let h = String(hex || "").replace("#", "");
    if (h.length !== 6) h = "FFD54F";
    let v = parseInt("FF" + h, 16);
    if (isNaN(v)) v = 4294956367;
    return v > 2147483647 ? v - 4294967296 : v;
}

/**
 * 上报「当前动作」。同一个动作重复上报不会重置计时（否则秒表永远是 0.0s）。
 * 只在文字/状态变化时才算新动作；渲染按 120ms 节流，剩下的交给 1 秒心跳。
 */
function act(code, text, ok) {
    let now = Date.now();
    // 【v29 修复】v28 将 ok=-1 误写为 (ok ? 1 : 0)，导致所有红色失败态 ⛔ 全被转成绿色 ✅(1)！
    let o = (ok > 0) ? 1 : ((ok < 0) ? -1 : 0);
    if (actCur.code === code && actCur.text === text && actCur.ok === o) return actCur;
    actCur = { code: code || "", text: String(text || ""), at: now, ok: o, endAt: o ? now : 0 };
    if (now - actLastRender > 120) {
        actLastRender = now;
        try { renderFloaty(false); } catch (e) { }
    }
    return actCur;
}

function updateFloaty(status) {
    if (status) {
        lastFloatyStatus = status;
        if (!(actCur.code === "" && actCur.text === status && actCur.ok === 0)) {
            actCur = { code: "", text: String(status), at: Date.now(), ok: 0, endAt: 0 };
        }
    }
    renderFloaty(false);
}

// 悬浮窗渲染：时间按 endAt 实时算，所以每秒都会自己减少
function renderFloaty(fromTicker) {
    if (!floatWindow) return;
    let now = Date.now();
    let lines = [];
    let lineColors = [];
    // 【1分钟版】浮窗仅展示目标房（路标房不占行，防止界面被无关直播间撑满）
    let src = targetOrderRooms();
    if (!src.length) {
        src = rooms.filter(function (r) { return r && isTargetSlot(r) && !r.closed; });
    }
    let totalSlots = Math.min(PATROL_MAX_LIMIT, src.length);
    let activeTotal = 0, closedInOrder = 0;
    for (let i = 0; i < totalSlots; i++) {
        let item = src[i];
        let nm = (typeof item === "string") ? item : (item ? item.name : "");
        if (!nm) { lines.push((i + 1) + ". -"); lineColors.push("#FFFFFF"); continue; }
        let r = findRoomByName(nm);
        let isHere = curName && sameShop(nm, curName);
        let s = (isHere ? "▶" : "") + (i + 1) + "." + dispName(nm);
        if (r && r.closed) {
            closedInOrder++;
            lines.push(s + " 已下播");
            lineColors.push("#9E9E9E");
            continue;
        }
        activeTotal++;
        lineColors.push("#FFFFFF");
        if (!r) { lines.push(s + "  ?"); continue; }
        else if (r.isJoined && r.endAt > now) s += " " + fmtSec((r.endAt - now) / 1000) + "已报";
        else if (r.needFanClub && storage.get("fanClubMode", "off") !== "auto" && !r.isJoined) {
            s += (r.endAt > now ? " " + fmtSec((r.endAt - now) / 1000) : "") + " 粉丝团✘";
        }
        else if (r.endAt > now) {
            s += " " + fmtSec((r.endAt - now) / 1000);
            if (r.prizeOK === true) s += "✔";
            else if (r.prizeOK === false) s += "✘";
            else s += "?";
        }
        else if (r.prizeOK === false) s += " ✘非目标";
        else if (r.endAt > 0 && r.endAt <= now) s += " 已开奖";
        else if (now < (r.timeBugUntil || 0)) s += " 异常⚠" + Math.round((r.timeBugUntil - now) / 1000) + "s";
        else if (r.bagState === "REVISIT") s += " 待回访";
        else if (r.needTime || r.hasBag || r.bagState === "SEEN") s += " 有袋";
        else if (r.bagState === "NONE") s += " 无";
        else s += " 未知";
        lines.push(s);
    }
    // 未在 order 列表内的散落已关提示仍补打在底部（不与原位「已下播」重复）
    let maxLines = 12;
    let extraClosedN = 0;
    for (let ci = 0; ci < closedBadges.length; ci++) {
        let cb = closedBadges[ci];
        if (indexInOrder(cb.name) !== -1) continue;
        if (hasTargetFilter() && !matchesAnyTargetKeyword(cb.name)) continue;
        extraClosedN++;
        if (lines.length < maxLines) {
            let ageMin = Math.floor((Date.now() - cb.at) / 60000);
            let nmB = dispName(cb.name);
            if (nmB.length > 6) nmB = nmB.slice(0, 6);
            lines.push("✖" + nmB + (cb.offList ? " 已下播" : " 已关") +
                (ageMin >= 1 ? "·" + ageMin + "分" : ""));
            lineColors.push("#9E9E9E");
        }
    }
    let joined = parseInt(storage.get("joinCount", 0), 10) || 0;
    let winN = parseInt(storage.get("winCount", 0), 10) || 0;
    let closedN = closedInOrder + extraClosedN;
    let joinedRooms = 0;
    for (let i = 0; i < src.length; i++) {
        let it = src[i];
        let nm = (typeof it === "string") ? it : (it ? it.name : "");
        let rr = nm ? findRoomByName(nm) : null;
        if (rr && !rr.closed && rr.isJoined && rr.endAt > now) joinedRooms++;
    }
    let bottom = isPaused ? "已暂停(点继续)"
        : ("报" + joinedRooms + "/" + activeTotal + " 中" + winN + " 抢" + joined + (closedN ? " ✖" + closedN : ""));

    let actTxt = "", actColor = "#FFD54F";
    if (actCur.text) {
        let mark = actCur.ok > 0 ? "✅" : (actCur.ok < 0 ? "⛔" : "▶");
        let body = actCur.text;
        if (body.length > 14) body = body.slice(0, 14) + "…";
        let secs = ((actCur.endAt || now) - actCur.at) / 1000;
        let dur = (secs >= 1) ? (" · " + secs.toFixed(1) + "s") : "";
        actTxt = mark + " " + body + dur;
        actColor = actCur.ok > 0 ? "#7CE38B" : (actCur.ok < 0 ? "#FF8A80" : "#FFD54F");
    }

    let onList = (fromTicker && (now - lastListChkAt < (isPaused ? 700 : 2500))) ? floatyOnList : listPageQuick();
    if (onList && now >= resyncSuppressUntil && order.length >= 2 && !hasLiveInputQuick() && !readTitleNodeOnly()) {
        _listTickerHits++;
        if (_listTickerHits >= 2) wasOnLiveList = true;
    } else if (!onList || hasLiveInputQuick()) {
        _listTickerHits = 0;
    }
    if (onList !== floatyAtTop) floatyPlace(onList);
    let peek = now < floatyPeekUntil;
    let fold = (floatyFolded || onList) && !peek;
    let titleTxt;
    if (fold) {
        let t = actCur.text || lastFloatyStatus || "待机";
        if (t.length > 8) t = t.slice(0, 8);
        let mk = actCur.ok > 0 ? "✅" : (actCur.ok < 0 ? "⛔" : "⚡");
        titleTxt = mk + t + " 报" + joinedRooms + "/" + activeTotal + (onList ? "" : " ▾");
    } else {
        titleTxt = "1分钟-12-2 v43 ▴";
    }

    ui.run(function () {
        try {
            if (!floatWindow) return;
            try { if (floatWindow.fwTitle) floatWindow.fwTitle.setText(titleTxt); } catch (e) { }
            let views = [floatWindow.fwL0, floatWindow.fwL1, floatWindow.fwL2, floatWindow.fwL3, floatWindow.fwL4, floatWindow.fwL5,
                floatWindow.fwL6, floatWindow.fwL7, floatWindow.fwL8, floatWindow.fwL9, floatWindow.fwL10, floatWindow.fwL11];
            for (let i = 0; i < views.length; i++) {
                if (!fold && i < lines.length) {
                    views[i].setText(lines[i]);
                    try { views[i].setTextColor(actColorInt(lineColors[i] || "#FFFFFF")); } catch (eC) { }
                    views[i].setVisibility(0);
                } else {
                    views[i].setText("");
                    views[i].setVisibility(8);
                }
            }
            if (floatWindow.fwAct) {
                if (fold || !actTxt) floatWindow.fwAct.setVisibility(8);
                else {
                    floatWindow.fwAct.setText(actTxt);
                    try { floatWindow.fwAct.setTextColor(actColorInt(actColor)); } catch (e2) { }
                    floatWindow.fwAct.setVisibility(0);
                }
            }
            if (floatWindow.fwStat) {
                if (fold) floatWindow.fwStat.setVisibility(8);
                else { floatWindow.fwStat.setText(bottom); floatWindow.fwStat.setVisibility(0); }
            }
        } catch (e) { }
    });
}

// 独立 1 秒心跳：主循环在忙（等弹窗/开奖）时，秒数也照样在跳
function startFloatyTicker() {
    if (tickerOn) return;
    tickerOn = true;
    threads.start(function () {
        while (tickerOn) {
            try { if (floatWindow) renderFloaty(true); } catch (e) { }
            sleep(1000);
        }
    });
}

function stopFloatyTicker() { tickerOn = false; }

/*
 * 【v36】方案 B 窄窗全名版 + 秀气双排按钮：
 *   宽度 108dp + padding 3dp（1080P 下约占屏宽 32%），正文缩为 6sp 可放全 10 字完整店名 + 倒计时不留多余黑边；
 *   按钮高度缩至 11dp / 6sp，按用户分组习惯排列：
 *     上排（4 键）：上 ｜ 下 ｜ 验 ｜ 自
 *     下排（3 键）：序 ｜ 暂停 ｜ 结束
 */
function initFloaty() {
    try {
        floatWindow = floaty.rawWindow(
            <frame bg="#CC000000" padding="3 2" cornerRadius="6dp">
                <vertical w="108dp" margin="0" padding="0">
                    <text id="fwTitle" text="1分钟-12-2 v43 ▴" textColor="#7FD1FF" textSize="7.5sp" textStyle="bold" includeFontPadding="false" maxLines="1" ellipsize="end"/>
                    <view bg="#44FFFFFF" h="1px" w="*" margin="0 1.5dp"/>
                    <text id="fwL0" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0"/>
                    <text id="fwL1" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL2" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL3" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL4" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL5" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL6" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL7" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL8" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL9" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL10" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <text id="fwL11" text="" textColor="#FFFFFF" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false" margin="0" visibility="gone"/>
                    <view bg="#44FFFFFF" h="1px" w="*" margin="0 1.5dp"/>
                    <text id="fwAct" text="▶ 待机" textColor="#FFD54F" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false"/>
                    <text id="fwStat" text="报0/0 中0 抢0" textColor="#FFD700" textSize="6.5sp" maxLines="1" ellipsize="end" includeFontPadding="false"/>
                    <horizontal gravity="center_vertical" marginTop="1.5dp">
                        <text id="fwPrevBtn" text="上" bg="#1E5AA8" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" padding="0" includeFontPadding="false" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwNextBtn" text="下" bg="#1E5AA8" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" padding="0" includeFontPadding="false" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwVerifyBtn" text="验" bg="#00695C" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" padding="0" includeFontPadding="false" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwAutoBtn" text="自" bg="#5E35B1" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" padding="0" includeFontPadding="false" h="11dp" w="0dp" layout_weight="1"/>
                    </horizontal>
                    <horizontal gravity="center_vertical" marginTop="1dp">
                        <text id="fwSelectBtn" text="选" bg="#2E7D32" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" padding="0" includeFontPadding="false" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwResyncBtn" text="序" bg="#00838F" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" padding="0" includeFontPadding="false" h="11dp" w="0dp" layout_weight="1" marginRight="1dp"/>
                        <text id="fwPauseBtn" text="暂停" bg="#E68A00" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" padding="0" includeFontPadding="false" h="11dp" w="0dp" layout_weight="1.15" marginRight="1dp"/>
                        <text id="fwStopBtn" text="结束" bg="#D93025" textColor="#FFFFFF" textSize="6.5sp" textStyle="bold" gravity="center" padding="0" includeFontPadding="false" h="11dp" w="0dp" layout_weight="1.15"/>
                    </horizontal>
                </vertical>
            </frame>
        );
        let p0 = floatyPosFor(false);
        floatWindow.setPosition(p0.x, p0.y);
        floatWindow.setTouchable(true);
        floatyHidden = false;

        // 【v28】点标题 = 收起 / 展开。列表页长期收起（要腾出卡片区），点一下只临时展开 6 秒。
        floatWindow.fwTitle.on("click", function () {
            if (floatyOnList) {
                // 列表页不能长期展开（会压住卡片），但可以临时看一眼
                floatyPeekUntil = Date.now() + 6000;
                toast("列表页临时展开 6 秒，之后自动收起");
                try { threads.start(function () { renderFloaty(); }); } catch (e) { }
                return;
            }
            floatyFolded = !floatyFolded;
            toast(floatyFolded ? "浮窗已收起（点标题展开）" : "浮窗已展开");
            try { threads.start(function () { renderFloaty(); }); } catch (e) { }
        });

        floatWindow.fwPauseBtn.on("click", function () {
            isPaused = !isPaused;
            syncPauseBtn();
            toast(isPaused ? "已暂停，可自由操作手机" : "已继续运行");
        });

        floatWindow.fwStopBtn.on("click", function () {
            toast("正在结束脚本...");
            try { isPaused = false; } catch (e) { }
            manualReq = "";
            threads.start(function () {
                stopAll();
            });
        });

        // 【v11】手动干预：只下单，由工作线程执行（见 12.8 的说明）
        floatWindow.fwPrevBtn.on("click", function () { requestManual("prev"); });
        floatWindow.fwNextBtn.on("click", function () { requestManual("next"); });
        floatWindow.fwVerifyBtn.on("click", function () { requestManual("verify"); });
        // 【v12】自：按当前记录的时间，自动去最早开奖的那间
        floatWindow.fwAutoBtn.on("click", function () { requestManual("auto"); });
        // 【v33】序：保留已报名/倒计时状态，快速重整房间物理顺序（不重启）
        floatWindow.fwSelectBtn.on("click", function () { requestManual("select"); });
        floatWindow.fwResyncBtn.on("click", function () { requestManual("resync"); });
    } catch (e) {
        log("悬浮窗创建失败（不影响运行）: " + e);
        floatWindow = null;
    }
}

// ==================== 14. 主循环 ====================

/**
 * 【v20】巡查续扫：把「设了 5 间、实际只登记 2 间」的缺口补上。
 *
 * 为什么重写：v15 的 probeNewRoom 只挂在 STAY(rem>200) 一个分支上。
 *   实机 22:43 的链路是：巡查被「8 秒后开奖」打断 → 只登记 2 间 → 开奖后本房 endAt=0、
 *   bagState=REVISIT → chooseNext ① 无条件 STAY(rem=0) → rem>200 永远不成立 →
 *   probeNewRoom 一次都没被调用 → 剩下 3 间只能靠人手动下滑。
 * 现在的调用点：主循环拿到 chooseNext 的结论之后（IDLE / STAY 且不紧张时）。
 * 规则：
 *   ① 还差间数就找；开局阶段（patrolInitial）不受「自动补找」开关影响；
 *   ② 找完一格按住调度至少 max(enterWaitSec+6, 22) 秒（patrolHoldUntil），先在新房把袋扫完再继续；
 *   ③ 每个提前返回都留日志（节流），不再有「什么都不做也不说」的分支。
 */
function patrolStep(curRoom, maxN) {
    let targetCap = maxTargetCount();
    if (allTargetKeywordsMatched() || activeTargetCount() >= targetCap) { patrolInitial = false; return "DONE"; }
    // 物理确认到底了 → 10 分钟内不再找（新直播间不会这么快冒出来）
    if (patrolTailAt && Date.now() - patrolTailAt < 600000) {
        patrolInitial = false;
        return "TAIL";
    }
    if (!patrolInitial && !storage.get("autoDiscover", true)) return "OFF";
    if (manualBusy || manualReq) return "MANUAL";
    let now = Date.now();
    if (now < manualHoldUntil) return "MANUAL";
    if (now < patrolRetryAt) return "BACKOFF";
    if (now - lastPatrolAt < 1500) return "WAIT";

    // 真有一间马上开奖 → 清掉落地保护并先顾开奖，回来再找（ⓞ 赶开奖在调度里也是最高优先级）
    let rushSecP = cfgNum("rushDrawSec", 75, 20, 120);
    let ug = urgentDrawRoom(curRoom, rushSecP + 12);
    if (ug) {
        patrolHoldUntil = 0;
        if (now - lastPatrolLogAt > 20000) {
            lastPatrolLogAt = now;
            log("还差 " + (maxN - order.length) + " 间，但「" + shortName(ug.room.name) +
                "」" + fmtSec(ug.rem) + " 后开奖，先顾开奖");
        }
        return "URGENT";
    }
    // 本房袋马上要开 → 现在滑走就白报了
    if (curRoom && curRoom.endAt > now && (curRoom.endAt - now) < Math.max(60, rushSecP + 15) * 1000) return "SOON";
    // 刚落地 3 秒内不滑：渲染还没完，滑了容易读到中间态
    if (now - lastNavAt < 3000) return "SETTLE";
    if (curRoom && curRoom.visitPurpose === "timegap") return "BUSY";

    lastPatrolAt = now;
    let from = curRoom ? curRoom.name : "";

    // 【v21】先回到「已经扫到的最深处」再往下滑。
    //   为什么必须这样：每进一间房要等 16 秒袋才渲染出来，而调度每隔 20~40 秒就会
    //   把人搬走一次（最早开奖的房 / 补看的房 / 登记时间的房）。从 curRoom 重新往下滑，
    //   每次只前进一格就又被打断 → 6 间房永远只在 1、2、3 之间打转（用户实测）。
    let deepPos = sweepDeepest ? indexInOrder(sweepDeepest) : -1;
    let atPos = from ? indexInOrder(from) : -1;
    if (deepPos > atPos && atPos >= 0) {
        log("巡查续扫：已扫到「" + shortName(sweepDeepest) + "」，先回到那里继续（当前「" +
            shortName(from) + "」）");
        let okDeep = travelTo(sweepDeepest);
        // 【v29】若回深处途中处理了下播页/回到列表/滑出推荐流，必须立即中止本轮巡查！
        //   否则 v28 会拿旧 from 继续往下盲滑，滑出关注流进推荐视频。
        if (stopReason || Date.now() - lastEndedEscapeAt < 8000 || isLiveList() || feedUiHit(false)) {
            log("巡查续扫途中页面已变动/处理下播页 → 本轮巡查中止，交回调度");
            noteScriptRoom(isLiveList() ? "" : (readTitleNodeOnly() || curName));
            return "MOVED";
        }
        if (okDeep) from = sweepDeepest;
        else {
            log("巡查续扫未到达深处 → 放弃本次续滑，防错位滑进推荐流");
            noteScriptRoom(readTitleNodeOnly() || curName);
            return "NOMOVE";
        }
    }

    let hops = 0, tailHit = false;
    while (hops < 3) {
        log("巡查还差 " + Math.max(0, maxN - order.length) + " 间（已登记 " + order.length + "/" + maxN +
            "，当前「" + shortName(from) + "」）→ 下滑找一间新的");
        let pr = slideProbe(1, from);
        if (pr.ended) {
            log("巡查途中遇到下播页或推荐流 → 已脱离原位置，本轮巡查结束");
            noteScriptRoom(isLiveList() ? "" : (readTitleNodeOnly() || curName));
            return "MOVED";
        }
        if (!pr.moved) {
            let up = slideProbe(-1, from);
            if (up.ended) { noteScriptRoom(isLiveList() ? "" : (readTitleNodeOnly() || curName)); return "MOVED"; }
            if (up.moved) {
                trimOrderAtBoundary(from, 1, "", "巡查到底收缩");
                patrolTailAt = Date.now();
                patrolInitial = false;
                if (curRoom && !curRoom.tailAt) curRoom.tailAt = Date.now();
                log("下滑翻不动、上滑能翻 → 关注流到底了，实际只有 " + order.length + " 间（10 分钟内不再找）");
                let bk = slideOne(1);
                if (bk && from && !sameShop(bk, from)) log("回原房失败，落在「" + shortName(bk) + "」，交给主循环");
                tailHit = true;
            } else {
                patrolRetryAt = Date.now() + 54000;
                log("上下都翻不动（多半被弹窗/遮罩挡住）→ 60 秒后再找（还差 " +
                    Math.max(0, maxN - order.length) + " 间）");
                noteScriptRoom(readTitleNodeOnly() || curName);
                return "NOMOVE";
            }
            break;
        }
        hops++;
        let knownBefore = (indexInOrder(pr.name) !== -1) || !!findRoomByName(pr.name);
        syncOrder(pr.name, 1, true);
        let nr = getOrCreateRoom(pr.name, curPos);
        if (nr) {
            nr.lastCheckedAt = 0;          // 让「补看/登记时间」立刻能挑到它
            if (nr.bagState === "NONE") nr.bagState = "UNKNOWN";
            nr.noneUntil = 0;
        }
        updateSweepDeepest(pr.name);
        from = pr.name;
        updateFloaty("巡查 " + order.length + "/" + maxN + " " + shortName(pr.name));
        if (!knownBefore) {
            if (nr && isActiveTarget(nr)) {
                let newHoldSec = Math.max(cfgNum("enterWaitSec", 16, 8, 40) + 6, 22);
                patrolHoldUntil = Date.now() + newHoldSec * 1000;
                lastPatrolAt = Date.now();
                noteScriptRoom(pr.name);
                log("➕ 巡查到目标房间：" + pr.name + "（目标 " + activeTargetCount() + "/" + targetCap + "）");
                return "MOVED";
            }
            log("路过非目标房：" + shortName(pr.name) + "（继续找目标）");
            if (allTargetKeywordsMatched() || activeTargetCount() >= targetCap) {
                patrolInitial = false;
                return "MOVED";
            }
            pauseSleepManual(random(120, 220));
            continue;
        }
        log("经过已登记的房间：" + shortName(pr.name) + "（" + order.length + "/" + maxN + "），继续往下");
        pauseSleepManual(random(120, 220));
    }
    noteScriptRoom(isLiveList() ? "" : (readTitleNodeOnly() || curName));
    if (tailHit) return "TAIL";
    // 连滑 3 格都是老房 → 说明还没走到深处，下次决策点立刻接着滑（不等 6 秒冷却）
    patrolHoldUntil = Date.now() + 1200;
    lastPatrolAt = 0;
    return "MOVED";
}

/**
 * 【v40】判断此刻是否应先推进 patrolStep 补齐未读房间名（1..maxN），避免被老房 REVISIT/远期房饿死：
 *   - 赶开奖(≤rushSec) 或 临近开奖(≤rushSec+12 / 本房 ≤60s) 或 临近未报(≤max(rushSec+55, 100)s) 绝不让位；
 *   - 当 order.length < maxN 且当前是「IDLE / RESCAN / 余量充裕 STAY / 本房已无袋驻留 /
 *     GO 去等开奖(>exploreMargin) / GO 登记时间(最早房>exploreMargin) / 开局阶段远期 GO 去报名(>100s)」时，
 *     优先继续往下发现未读房名，彻底解决关闭两趟法后卡在 1~3 间循环不管 4~6 间的问题。
 */
function shouldDiscoverUnreadFirst(curRoom, dec, maxN, rushSec, exploreMargin) {
    let now = Date.now();
    if (allTargetKeywordsMatched() || activeTargetCount() >= maxTargetCount()) return false;
    if (patrolTailAt && now - patrolTailAt < 600000) return false;
    if (!patrolInitial && !storage.get("autoDiscover", true)) return false;
    if (now < manualHoldUntil || now < patrolRetryAt) return false;
    if (dec && dec.action === "GO" && dec.why === "赶开奖") return false;
    if (urgentDrawRoom(curRoom, rushSec + 12)) return false;
    if (curRoom && curRoom.endAt > now && (curRoom.endAt - now) < Math.max(60, rushSec + 15) * 1000) return false;

    if (!dec || dec.action === "IDLE") return true;
    if (dec.action === "RESCAN") return true;
    if (dec.action === "STAY") {
        if (dec.rem > exploreMargin) return true;
        if (dec.rem <= 1) {
            if (curRoom && curRoom.isJoined && !(curRoom.endAt > now + 2000)) return true;
            let stayedSinceNav = !lastNavAt || (now - lastNavAt > 12000);
            return !!(curRoom && (curRoom.bagState === "REVISIT" || curRoom.bagState === "NONE" || stayedSinceNav));
        }
        return false;
    }
    if (dec.action === "GO") {
        let e0 = earliestStayRoom(now, null);
        let e0Rem = (e0 && e0.endAt > now) ? (e0.endAt - now) / 1000 : 99999;
        if (dec.why === "去等开奖") {
            return !!(dec.room && dec.room.isJoined && dec.rem > exploreMargin && storage.get("leaveAfterJoin", true));
        }
        if (dec.why === "登记时间") {
            return (dec.budget || e0Rem) > exploreMargin;
        }
        if (dec.why === "去报名") {
            let joinUrgentFloor = Math.max(rushSec + 55, 100);
            return !!(patrolInitial && dec.rem > joinUrgentFloor && e0Rem > exploreMargin);
        }
    }
    return false;
}

/**
 * 【v20】开局巡查的「该不该收工」判据（替换原来死写的 hasImminentDraw(null, 90)）。
 *
 * 旧写法只要有一间房 90 秒内开奖就 break —— 设 5 间时，第 2 间有袋就收工，
 * 实机连续三局只登记 1~2 间。现在的口径是「还来不来得及赶回去」：
 *   滑一格 + 落地渲染 + 等袋约 14 秒，再留 8 秒余量 → 剩余 ≤ 回程 + 22 秒才收工。
 * 赶得上就继续找；收工后由 patrolStep 在主循环里接着找，不会永久丢掉剩下的间数。
 */
function discoveryBreakRoom() {
    let now = Date.now();
    let best = null, bestRem = 1e9;
    for (let i = 0; i < rooms.length; i++) {
        let r = rooms[i];
        if (!isActiveTarget(r)) continue;
        if (r.prizeOK === false) continue;
        if (!r.endAt || r.endAt <= now) continue;
        let rem = (r.endAt - now) / 1000;
        if (rem > 120) continue;
        let cost = travelCostSec(r);
        if (rem > cost + 22) continue;   // 还来得及再找一间
        if (rem < bestRem) { bestRem = rem; best = r; }
    }
    return best;
}

/**
 * 【v21】巡查进度记忆：只往「更深」记，不往回退。
 * 为什么需要：order 会被 syncOrder 的 splice 改短，位置会失效；这里每次重算，
 * 失效就当作「没记录过」，不要让一个幽灵名字把巡逻卡在原地。
 */
function updateSweepDeepest(name) {
    if (!name) return;
    let i = indexInOrder(name);
    if (i < 0) return;
    let cur = sweepDeepest ? indexInOrder(sweepDeepest) : -1;
    if (cur < 0 || i > cur) { sweepDeepest = name; sweepDeepestPos = i; }
}

/**
 * 【v21】一间房「到访一次」的完整动作：等袋 → 记时间 → 判奖品 → 报名。
 * 从 discoveryInterleaved 的循环体里抽出来，供第二趟（timeSweep）复用。
 * 返回 true 表示这一趟确实看到了袋。
 */
function scanRoomOnce(room, tag) {
    if (!room || !isActiveTarget(room)) return false;
    // 已经有权威时间、也报过名了 → 这趟不用再看（守着开奖是主循环的事）
    if (room.isJoined && room.endAt > Date.now() + 30000) return false;
    if (!(room.prizeOK === null || (storage.get("immediateJoin", true) && !room.isJoined))) return false;

    // 【v21】写之前先确认「画面真的是这间房」。
    //   两趟法是「travelTo 过去再读」，一旦 travelTo 谎报成功 / 中途被人手动切走，
    //   这里就会把 A 房的时间写到 B 房头上（v8 专门治过的老毛病）。
    //   读不到标题（弹窗遮挡）时放行：那不代表位置错了。
    let hereNow = readTitle();
    if (hereNow && !sameShop(hereNow, room.name)) {
        log("[" + shortName(room.name) + "] 当前画面是「" + shortName(hereNow) +
            "」，不是本房 → 这趟不写时间");
        setCursor(hereNow);
        return false;
    }

    let bag = waitBagInRoom(room);
    if (!bag) {
        if (manualPending()) return false;          // 人插手了，别给本房定性
        if (room.closed) { log("[" + (tag || "巡查") + "] 本房已下播，跳过"); return false; }
        // 【v21】已知袋的房这次没扫到 → 多半是画面还没渲染完（本轮只扫了 4 秒），
        //   不是「袋没了」。保留原来的时间和 SEEN 状态，别把它打回 UNKNOWN 招来无谓补看。
        if (room.endAt > Date.now() + 30000 && room.endAtSrc === "popup") {
            log("[" + shortName(room.name) + "] 已知袋这次没扫到（画面未渲染完），保留原时间 " +
                fmtSec((room.endAt - Date.now()) / 1000));
            return false;
        }
        room.lastCheckedAt = Date.now();
        room.bagState = "UNKNOWN";
        log("[" + shortName(room.name) + "] 暂时没看到福袋，等会儿回来补抓");
        return false;
    }
    lastFoundBagGlobalAt = Date.now();
    let bagSnapS = snapshotBagState(room);
    applyDetectedBagState(room, bag);
    if (!(room.endAt > Date.now() + 5000 && room.endAtSrc === "popup")) room.needTime = true;
    if (storage.get("immediateJoin", true) && !room.isJoined &&
        room.prizeOK !== false && !joinBlocked(room, Date.now())) {
        let okS = joinFlow(room, bag);
        if (!okS && !hasBagConfirmEvidence(bag) && bagSnapS && !bagSnapS.hasBag) {
            restoreUnconfirmedBagState(room, bagSnapS);
        }
    } else if (room.prizeOK === null || !(room.endAt > Date.now() + 5000 && room.endAtSrc === "popup")) {
        let prizeOptsS = { keepOpenForJoin: true };
        let okJ2 = judgeRoomPrize(room, bag, prizeOptsS);
        if (!okJ2 && !hasBagConfirmEvidence(bag) && bagSnapS && !bagSnapS.hasBag) {
            restoreUnconfirmedBagState(room, bagSnapS);
        }
        if (okJ2 && prizeOptsS.keptDetail) {
            joinFlow(room, bag, prizeOptsS.keptDetail);
        }
    }
    return true;
}

/**
 * 【v21】第一趟：只读房名。约 2 秒/间，6 间约 12 秒。
 *
 * 为什么单独一趟：新进直播间房名 0.3~0.6 秒就能读，但福袋要 12~15 秒才渲染
 *   （waitBagInRoom 的 16 秒就是为它设的）。把「读名」和「等袋」混在一起，
 *   每间要 26 秒，6 间 160 秒 —— 这段时间里调度会插好几次「赶开奖/补看/登记时间」，
 *   每次打断都把「下一步往哪滑」打回起点，于是永远只在前面几间打转。
 *   单独一趟只做「读名 + 下滑」，没有可失败的分支，也不会被等袋拖住。
 *
 * 判「翻动了没有」用 readTitleLoose（不校验像不像店名），
 *   只判断「画面变了没有」；合法名字能不能入库，交给 isPlausibleTitle。
 */
function nameSweep(maxN) {
    let targetCap = maxTargetCount();
    let scanCap = hasTargetFilter() ? Math.max(14, targetCap * 6) : Math.max(targetCap + 4, 6);
    log("=== 第一趟：只读房间名（目标 " + targetCap + " 间，最多扫 " + scanCap + " 格）===");
    let lastRaw = readTitleLoose() || curName || "";
    let missSeq = 0, slides = 0, dup = 0, t0 = Date.now();
    let abortedReason = "";

    function sweepHitDone() {
        return hasTargetFilter() ? allTargetKeywordsMatched() : (activeTargetCount() >= targetCap);
    }

    for (let guard = 0; guard < scanCap * 2 && order.length < scanCap && !sweepHitDone(); guard++) {
        waitIfPaused();
        if (manualPending()) {
            log("第一趟：收到手动指令，先停下（目标 " + activeTargetCount() + "/" + targetCap + "）");
            return { ok: false, aborted: "manual" };
        }
        let raw = readTitleLoose();
        if (!raw || !isPlausibleTitle(raw)) {
            if (isEndedPage(true)) {
                log("第一趟：当前是下播页 → 回关注列表重进");
                escapeEndedPage(null, "");
                lastRaw = readTitleLoose() || lastRaw;
                pauseSleepManual(random(200, 400));
                continue;
            }
            if (feedUiHit(true)) {
                log("第一趟：识别到推荐/关注流 → 中止巡查并自救回列表");
                recoverToLiveList("nameSweep 误入推荐流");
                abortedReason = "feed";
                break;
            }
        }
        if (!raw) {
            if (isLiveList()) { log("第一趟：掉到关注列表页了 → 提前结束"); break; }
            raw = lastRaw;
        }
        let okName = !!(raw && isPlausibleTitle(raw));
        if (okName && indexInOrder(raw) === -1 && feedUiHit(false)) {
            log("⚠ 读到「" + raw + "」，但画面是推荐流 → 不入册，继续往下滑");
            okName = false;
        }
        if (okName) {
            let isNew = indexInOrder(raw) === -1;
            syncOrder(raw, 1);
            updateSweepDeepest(raw);
            let rm = getOrCreateRoom(raw, curPos);
            missSeq = 0;
            if (isNew) {
                let tagT = isTargetSlot(rm) ? "目标" : "路标";
                log("① " + tagT + "房 " + activeTargetCount() + "/" + targetCap + "（流第" + order.length + "格）：" + raw);
                updateFloaty("读名 " + activeTargetCount() + "/" + targetCap);
            } else dup++;
        } else {
            missSeq++;
            if (raw) log("⚠ 读到「" + raw + "」但不像店名 → 不入册，继续往下滑");
            if (missSeq >= 3) { log("连续 3 次读不到有效房名 → 认为这一趟到头了"); break; }
        }
        if (sweepHitDone() || order.length >= scanCap) break;
        let pr = slideProbeLoose(1, raw || lastRaw);
        slides++;
        if (pr.ended) {
            if (pr.feed) {
                if (order.length >= 2) {
                    patrolTailAt = Date.now();
                    patrolInitial = false;
                    let tailNmF = raw || lastRaw || order[order.length - 1];
                    let tailRF = tailNmF ? findRoomByName(tailNmF) : null;
                    if (tailRF && !tailRF.tailAt) tailRF.tailAt = Date.now();
                }
                log("第一趟：下滑已滑出关注直播流并退回列表 → 结束向下扫描");
                break;
            }
            log("第一趟：滑到下播页 → 已回关注列表重进");
            lastRaw = readTitleLoose() || lastRaw;
            pauseSleepManual(random(200, 400));
            continue;
        }
        if (!pr.moved) {
            log("下滑翻不动 → 反向探一次，确认是「到底了」还是「被挡住」");
            pauseSleepManual(600);
            let rev = slideProbeLoose(-1, raw || lastRaw);
            if (rev.ended) {
                if (rev.feed) break;
                lastRaw = readTitleLoose() || lastRaw;
                pauseSleepManual(random(200, 400));
                continue;
            }
            if (rev.moved) {
                patrolTailAt = Date.now();
                patrolInitial = false;
                let tailNm = raw || lastRaw || (order.length ? order[order.length - 1] : "");
                let tailR = tailNm ? findRoomByName(tailNm) : null;
                if (tailR && !tailR.tailAt) tailR.tailAt = Date.now();
                log("上滑能翻 → 到底了（共扫 " + order.length + " 格，目标 " + activeTargetCount() + " 间）");
                if (rev.name) setCursor(rev.name);
                break;
            }
            pauseSleepManual(1200);
            let pr2 = slideProbeLoose(1, raw || lastRaw);
            slides++;
            if (pr2.ended || !pr2.moved) break;
            pr = pr2;
        }
        lastRaw = pr.raw || pr.name;
        pauseSleepManual(random(150, 300));
    }

    // 若用户从列表中间手动进房开局，向下扫到底还没找齐目标 → 回第一格再向上找！
    if (!sweepHitDone() && !abortedReason && !manualPending() && order.length > 0 && !isLiveList()) {
        log("向下未找齐全部目标（当前 " + activeTargetCount() + "/" + targetCap + "），回顶部再向上探寻…");
        if (travelTo(order[0])) {
            let upRaw = readTitleLoose() || order[0];
            for (let ug = 0; ug < 10 && !sweepHitDone(); ug++) {
                waitIfPaused();
                if (manualPending() || stopReason) break;
                let prUp = slideProbeLoose(-1, upRaw);
                slides++;
                if (prUp.ended || !prUp.moved) break;
                let nmUp = prUp.raw || prUp.name;
                if (nmUp && isPlausibleTitle(nmUp) && indexInOrder(nmUp) === -1) {
                    syncOrder(nmUp, -1);
                    let rmU = getOrCreateRoom(nmUp, curPos);
                    log("① 向上补录" + (isTargetSlot(rmU) ? "目标" : "路标") + "：" + nmUp);
                }
                upRaw = nmUp || upRaw;
                pauseSleepManual(random(150, 280));
            }
        }
    }

    // 若填了关键词且流内仍缺某家 → 尝试从列表页按关键词补进一次
    if (hasTargetFilter() && !allTargetKeywordsMatched() && !manualPending() && !stopReason) {
        let miss = missingTargetKeywords();
        if (miss.length > 0) {
            log("流内未找全指定关键词（缺：" + miss.join("、") + "），回列表核实一次…");
            if (ensureLiveList()) {
                let enteredMiss = false;
                for (let mi = 0; mi < miss.length; mi++) {
                    if (enterFromListByName(miss[mi], 9000)) {
                        let tm = readTitle();
                        if (tm) {
                            syncOrder(tm, 1);
                            getOrCreateRoom(tm, curPos);
                            log("✅ 列表补找到指定目标：" + tm);
                            enteredMiss = true;
                        }
                        break;
                    }
                }
                if (!enteredMiss) {
                    log("列表中暂未开播：" + miss.join("、"));
                    let firstTgt = activeTargetRooms()[0];
                    if (firstTgt) enterFromListByName(firstTgt.name, 9000);
                    else enterFirstLiveCard();
                }
            }
        }
    }

    let used = Math.round((Date.now() - t0) / 1000);
    log("=== 第一趟结束：目标 " + activeTargetCount() + "/" + targetCap + " 间（总格数 " + order.length +
        "），滑了 " + slides + " 次，用了 " + used + " 秒 ===");
    return { ok: !abortedReason, aborted: abortedReason };
}

/**
 * 【v33】记录 travelTo 转场结果：连续 2 次失败且目标仍在队列中，怀疑顺序已大面积错位，自动触发重整。
 */
function noteTravelOutcome(ok, targetName) {
    if (ok) { navStallStreak = 0; return; }
    let tr = targetName ? findRoomByName(targetName) : null;
    if (!tr || tr.closed || indexInOrder(targetName) === -1) return;
    navStallStreak++;
    let maxN = maxTargetCount();
    if (navStallStreak >= 2 && order.length >= 2 && Date.now() - lastResyncAt > 60000 && !needOrderResync) {
        needOrderResync = "连续 " + navStallStreak + " 次转场未能到位";
        resyncFromTop = false;
        log("⚠ " + needOrderResync + "（设 " + maxN + "/记录 " + order.length + " 间）→ 将自动重整房间顺序");
    }
}

/**
 * 【v33】在「不重启插件、不丢失各房已报名/开奖时间/奖品进度」的前提下，快速重整物理顺序：
 *   1) 必要时向上翻到关注流第 1 间（fromTop=true 时跳过上爬）；
 *   2) 保留 rooms[] 不清零，仅重置 order[] 与边界/导航失败缓存；
 *   3) 跑一遍 nameSweep(maxN)（只读房名，约 15~25 秒，不开窗、不等 16 秒）；
 *   4) 存活的房间自动接回原 rooms[] 对象（已报/倒计时完整保留），未出现的标为不在流中（设 6 变 5 自动收缩）。
 */
/**
 * 【v37】重整顺序后把 oldOrder 里已下播/不在流中的房原位插回 order[]（如 2 号「富源」仍稳居第 2 格），
 *   避免退到底部变成「✖某店 已下播」并打乱后面房序；设 inFeedSlot=false 供 travelStepCount 跳过物理格数。
 */
function preserveClosedSlotsAfterResync(oldOrder, markMissingClosed) {
    if (!oldOrder || !oldOrder.length) return 0;
    let droppedCnt = 0;
    for (let i = 0; i < oldOrder.length; i++) {
        let nm = oldOrder[i];
        if (!nm || indexInOrder(nm) !== -1) continue;
        let r = findRoomByName(nm);
        let shouldKeep = (r && r.closed) || markMissingClosed;
        if (!shouldKeep) continue;

        let insertAt = -1;
        for (let k = i - 1; k >= 0; k--) {
            let pi = indexInOrder(oldOrder[k]);
            if (pi !== -1) { insertAt = pi + 1; break; }
        }
        if (insertAt === -1) {
            for (let k = i + 1; k < oldOrder.length; k++) {
                let ni = indexInOrder(oldOrder[k]);
                if (ni !== -1) { insertAt = ni; break; }
            }
        }
        if (insertAt === -1) insertAt = order.length;
        if (order.length < PATROL_MAX_LIMIT) {
            order.splice(insertAt, 0, nm);
            clearClosedBadge(nm);
        }
        if (r && !r.closed && markMissingClosed) {
            if (markDroppedFromOrder(r.name, "重整顺序后已不在流内", false)) droppedCnt++;
        } else if (r && r.closed) {
            r.inFeedSlot = false;
        }
    }
    if (markMissingClosed) {
        for (let i = 0; i < rooms.length; i++) {
            let rr = rooms[i];
            if (!rr || rr.closed) continue;
            if (indexInOrder(rr.name) === -1) {
                if (markDroppedFromOrder(rr.name, "重整顺序后已不在流内", false)) droppedCnt++;
            }
        }
    }
    return droppedCnt;
}

function resyncRoomOrder(fromTop, why, maxNOpt) {
    let maxN = maxNOpt || maxTargetCount();
    needOrderResync = "";
    resyncFromTop = false;
    wasOnLiveList = false;
    navStallStreak = 0;
    lastResyncAt = Date.now();
    resyncSuppressUntil = Date.now() + 14000;

    manualBusy = true;
    try {
        log("🔄 开始重整房间顺序（原因：" + (why || "自动") + "，保留已报名/倒计时进度，上限 " + maxN + " 间）");
        act("resync", "重整顺序", 0);
        updateFloaty("重整顺序…");

        monthPayGuard(800);
        if (detectProductOverlay(false)) escapeProductOverlay("顺序重整前");
        if (popupBlockingQuick()) closePopupSmart(false, true);

        if (isLiveList()) {
            resyncSuppressUntil = Date.now() + 14000;
            if (enterFirstLiveCard()) {
                fromTop = true;
                pauseSleepManual(1200);
            } else {
                act("resync", "重整待机·在列表", -1);
                return false;
            }
        } else if (feedUiHit(true)) {
            resyncSuppressUntil = Date.now() + 14000;
            if (recoverToLiveList("顺序重整前在推荐流")) {
                if (isLiveList() && enterFirstLiveCard()) {
                    fromTop = true;
                    pauseSleepManual(1200);
                }
            } else {
                act("resync", "重整取消·推荐流", -1);
                return false;
            }
        }
        if (isEndedPage(true)) {
            let er = escapeEndedPage(null, "");
            if (er === "LIST" && isLiveList() && enterFirstLiveCard()) {
                fromTop = true;
                pauseSleepManual(1200);
            }
        }

        // 【v37】哪怕从列表重进(fromTop=true)，也先快速上探确认真的到了关注流第 1 间（最多 4 格，已在顶只试 1 下）
        //   防止列表滚动过导致点进第 4 间时从半山腰开扫，把上面几间正常房误标成「已下播」
        {
            let upFrom = readTitleLoose() || curName || "";
            let upLimit = fromTop ? 4 : Math.max(maxN + 2, 8);
            for (let u = 0; u < upLimit; u++) {
                waitIfPaused();
                if (manualPending() || stopReason) {
                    log("🔄 重整顺序：上爬期间收到中止/手动指令，保留原顺序");
                    act("resync", "重整取消", -1);
                    return false;
                }
                let prUp = slideProbeLoose(-1, upFrom);
                if (prUp.ended) {
                    if (prUp.feed) break;
                    if (isLiveList() && enterFirstLiveCard()) { fromTop = true; pauseSleepManual(1000); break; }
                    upFrom = readTitleLoose() || upFrom;
                    continue;
                }
                if (!prUp.moved) break;
                upFrom = prUp.raw || prUp.name || upFrom;
                pauseSleepManual(random(120, 240));
            }
        }

        if (manualPending() || stopReason) {
            log("🔄 重整顺序：开扫前收到中止/手动指令，保留原顺序");
            return false;
        }

        let oldOrder = order.slice();
        order = [];
        curPos = -1;
        curName = "";
        dir = 1;
        sweepDeepest = "";
        sweepDeepestPos = -1;
        patrolTailAt = 0;
        patrolRetryAt = 0;
        lastPatrolAt = 0;
        for (let i = 0; i < rooms.length; i++) {
            rooms[i].pos = -1;
            rooms[i].tailAt = 0;
            rooms[i].navFailUntil = 0;
            rooms[i].navFailCnt = 0;
        }

        let ns = nameSweep(maxN);
        compactOrder();

        if (order.length === 0 && oldOrder.length > 0 && !isLiveList() && !stopReason) {
            order = oldOrder;
            log("⚠ 重整未扫到有效房名，回退保留原队列（" + order.length + " 间）");
            act("resync", "重整回退", -1);
            return false;
        }

        if (ns && ns.ok && !stopReason) {
            let liveScanned = order.length;
            let droppedCnt = preserveClosedSlotsAfterResync(oldOrder, true);
            if (liveScanned > 0 && !allTargetKeywordsMatched() && activeTargetCount() < maxTargetCount() && patrolTailAt === 0) patrolInitial = true;
            else if (patrolTailAt > 0) patrolInitial = false;
            log("✅ 顺序重整完成：活跃 " + activeOrderCount() + "/" + maxN + " 间（列表占格 " + order.length +
                (droppedCnt ? "，原位标已下播 " + droppedCnt + " 间" : "") + "），原报名/时间进度全部保留");
        } else {
            preserveClosedSlotsAfterResync(oldOrder, false);
            log("⚠ 顺序重整未全扫完：暂录 " + order.length + " 间，未清掉其它原有房间进度");
        }

        let nowNm = readTitleLoose() || curName || "";
        curName = nowNm;
        curPos = nowNm ? indexInOrder(nowNm) : -1;
        wasOnLiveList = false;
        _listTickerHits = 0;
        lastResyncAt = Date.now();
        resyncSuppressUntil = Date.now() + 12000;
        act("resync", "重整完成 " + order.length + "间", 1);
        updateFloaty("重整:" + order.length + "间");
        return order.length > 0;
    } finally {
        manualBusy = false;
        noteScriptRoom(isLiveList() ? "" : (readTitleNodeOnly() || curName));
    }
}

/**
 * 【v33】在主循环安全点消费待执行的自动顺序重整（非手动强触发时，若别房 55s 内开奖且路没坏则先让开奖）。
 */
function tryRunPendingOrderResync(maxN) {
    if (!needOrderResync || manualPending() || isPaused || stopReason) return false;
    let nowR = Date.now();
    if (nowR - lastResyncAt < 45000) return false;
    let ug = (navStallStreak < 2) ? urgentDrawRoom(null, cfgNum("rushDrawSec", 45, 20, 120)) : null;
    if (ug) {
        if (nowR - lastResyncLogAt > 15000) {
            lastResyncLogAt = nowR;
            log("待自动重整顺序（" + needOrderResync + "），但「" + shortName(ug.room.name) +
                "」" + Math.round(ug.rem) + "s 后开奖，先赶开奖");
        }
        return false;
    }
    return resyncRoomOrder(resyncFromTop, needOrderResync, maxN);
}

/**
 * 【v21】第二趟：按名录逐间读时间 / 判奖品 / 报名。
 *
 * 顺序：已知「更早开奖」的先看；都没时间就按离当前位置最近（省路程）。
 * 为什么不能按物理顺序：6 间 × 26 秒 ≈ 2.5 分钟，如果第 1 间 40 秒后就开奖，
 *   按物理顺序走到第 3 间时它已经开完了。已知时间的一定要先顾早的。
 * 中途被开奖打断就直接返回：名录已经完整，打断只损失「时间还没读全」，
 *   不会像 v20 那样把剩下的房间整个丢掉（主循环的补看会接着读）。
 */
function timeSweep(maxN) {
    let names = [];
    for (let i = 0; i < order.length; i++) names.push(order[i]);
    if (!names.length) return;
    if (isLiveList()) { log("第二趟：当前在列表页，跳过（交给主循环重新进房）"); return; }

    let here = indexInOrder(curName);
    if (here < 0) here = curPos;
    if (here < 0) here = 0;

    let plan = [];
    for (let i = 0; i < names.length; i++) {
        let r = findRoomByName(names[i]);
        if (!r || !isActiveTarget(r)) continue;
        if (r.prizeOK === false) continue;
        if (r.isJoined && r.endAt > Date.now() + 30000) continue;
        plan.push({ room: r, idx: i, dist: Math.abs(i - here) });
    }
    plan.sort(function (a, b) {
        let t = Date.now();
        let ea = a.room.endAt > t ? a.room.endAt : 0;
        let eb = b.room.endAt > t ? b.room.endAt : 0;
        if (ea && eb && ea !== eb) return ea - eb;
        if (ea && !eb) return -1;
        if (!ea && eb) return 1;
        return a.dist - b.dist;
    });

    log("=== 第二趟：逐间读时间 / 判奖品 / 报名（" + plan.length + " 间）===");
    let done = 0, failGo = 0, t0 = Date.now();
    for (let i = 0; i < plan.length; i++) {
        waitIfPaused();
        if (manualPending()) {
            log("第二趟：收到手动指令，先停下（已读 " + done + " 间）");
            return;
        }
        let r = plan[i].room;
        if (!r || r.closed) continue;
        // 别房马上要开奖、而且现在动身还赶得上 → 先回去；剩下的留给主循环补看
        let brk = discoveryBreakRoom();
        if (brk && !sameShop(brk.name, r.name)) {
            log("「" + shortName(brk.name) + "」" + fmtSec(Math.max(0, (brk.endAt - Date.now()) / 1000)) +
                " 后开奖，先赶回去；第二趟还剩 " + (plan.length - i) + " 间（交给主循环补看）");
            return;
        }
        updateFloaty("读时间 " + (i + 1) + "/" + plan.length + " " + shortName(r.name));
        if (!sameShop(curName, r.name)) {
            if (!travelTo(r.name)) {
                log("去「" + shortName(r.name) + "」没到位 → 跳过（等补看）");
                failGo++;
                continue;
            }
        }
        if (scanRoomOnce(r, "第二趟")) done++;
    }
    let used = Math.round((Date.now() - t0) / 1000);
    log("=== 第二趟结束：读了 " + done + " 间" + (failGo ? "，没到位 " + failGo + " 间" : "") +
        "，用了 " + used + " 秒 ===");
}

// 开局巡查一遍：把 1~N 间都看一遍，记录每间的福袋时间与奖品，之后交给调度器
function discoveryInterleaved(maxN) {
    log("先巡查一遍，记录各房间的福袋时间与奖品（最多 " + maxN + " 间）");
    let maxIter = Math.max(maxN * 3 + 4, 16);
    let blankFailStreak = 0;
    for (let i = 0; i < maxIter; i++) {
        waitIfPaused();
        let here = readTitle();
        if (!here) {
            blankFailStreak++;
            if (isLiveList()) {
                // 【v9】列表里一间都进不去 → 说明都下播了，别再空点
                if (!enterFirstLiveCard()) {
                    let n0 = countLiveCards(2);
                    log("开局巡查：列表页扫到的「正在直播」卡片数：" + n0);
                    if (n0 === 0) finishNoRooms("关注列表里已没有正在直播的房间");
                    return;
                }
                blankFailStreak = 0;
                pauseSleep(1400);
                continue;
            }
            // 【v28】开局就可能停在下播页上（切进直播间后主播刚好下播）
            if (isEndedPageFast()) {
                escapeEndedPage(curName ? findRoomByName(curName) : null, "");
                pauseSleep(800);
                continue;
            }
            // 【v9】其他「像下播」的文案 → 老路子，同样只在读得出店名时才删房
            let ck0 = pageLooksEnded();
            if (ck0) ck0 = confirmRoomClosed();
            if (ck0) {
                let nmC0 = readEndedName();
                let rc0 = nmC0 ? findRoomByName(nmC0)
                    : (isEndedPageFast() ? null : (curName ? findRoomByName(curName) : null));
                if (rc0) markRoomClosed(rc0, ck0);
                else log("检测到「" + ck0 + "」但读不出店名 → 不删房间，退回列表");
                ensureLiveList();
                pauseSleep(1200);
                continue;
            }
            if (blankFailStreak >= 8) {
                log("开局巡查：连续读不到房名，交由主循环继续补找");
                break;
            }
            pauseSleep(600);
            continue;
        }
        blankFailStreak = 0;
        syncOrder(here, 1);
        let room = getOrCreateRoom(here, curPos);
        let targetCapI = maxTargetCount();
        log("巡查目标 " + Math.min(activeTargetCount(), targetCapI) + "/" + targetCapI + "：当前「" + shortName(here) + "」" +
            (isActiveTarget(room) ? "" : "（路标跳过）"));
        updateFloaty("巡查 " + Math.min(activeTargetCount(), targetCapI) + "/" + targetCapI + " " + shortName(here));
        if (room.closed || !isActiveTarget(room)) {
            let nx = slideOne(1);
            if (nx && !sameShop(nx, here)) syncOrder(nx, 1);
            continue;
        }
        if (room.prizeOK === null || (storage.get("immediateJoin", true) && !room.isJoined)) {
            let bag = waitBagInRoom(room);
            if (bag) {
                lastFoundBagGlobalAt = Date.now();
                // 【v30】左上角只标「有袋」，不信胶囊秒数/已参与
                room.hasBag = true;
                room.bagSeenAt = Date.now();
                if (room.bagState !== "SEEN") { room.bagState = "SEEN"; room.lastSeenAt = Date.now(); }
                if (!(room.endAt > Date.now() + 5000 && room.endAtSrc === "popup")) room.needTime = true;
                if (storage.get("immediateJoin", true) && !room.isJoined &&
                    room.prizeOK !== false && !joinBlocked(room, Date.now())) {
                    joinFlow(room, bag);
                } else if (room.prizeOK === null || !(room.endAt > Date.now() + 5000 && room.endAtSrc === "popup")) {
                    let prizeOptsI = { keepOpenForJoin: true };
                    let okJI = judgeRoomPrize(room, bag, prizeOptsI);
                    if (okJI && prizeOptsI.keptDetail) joinFlow(room, bag, prizeOptsI.keptDetail);
                }
            } else {
                // 【v9】waitBagInRoom 里已经确认下播的房：别把它的状态改回「未知」
                //   （CLOSED 被覆盖掉，调度器又会重新把它当待补抓的房）。
                if (room.closed) {
                    log("[开局巡查] 本房已下播，跳过");
                } else {
                    room.lastCheckedAt = Date.now();
                    room.bagState = "UNKNOWN";
                    log("[" + shortName(room.name) + "] 暂时没看到福袋，等会儿回来补抓");
                }
            }
        }
        updateFloaty("巡查 " + shortName(room.name));
        if (allTargetKeywordsMatched() || activeTargetCount() >= maxTargetCount()) break;
        // 【v20】旧写法是死写 90 秒：只要有一间房 90 秒内开奖就收工，
        //   设 5 间时第 2 间有袋就停（实机 20:03 / 21:34 只登记 1 间、22:43 只登记 2 间）。
        //   现在改成算账：剩余 ≤ 回程 + 22 秒才收工；赶得上就继续找下一间。
        let brk = discoveryBreakRoom();
        if (brk) {
            log("「" + shortName(brk.name) + "」" + fmtSec(Math.max(0, (brk.endAt - Date.now()) / 1000)) +
                " 后开奖，得赶回去；巡查还差 " + Math.max(0, maxN - order.length) + " 间，交给主循环继续找");
            break;
        }
        if (dir > 0 && (allTargetKeywordsMatched() || activeTargetCount() >= maxTargetCount())) break;
        // 【v15】滑不动要二次确认：报名刚结束时福袋弹窗还在淡出，手势会被它吃掉
        let pr = slideProbe(1, here);
        if (pr.ended) {
            log("[开局巡查] 滑到下播页 → 已回关注列表重进，本次巡查结束");
            break;
        }
        if (!pr.moved) {
            // 反向再探一次：上滑能翻 → 确实已经在关注流末尾；上下都翻不动 → 是被东西挡住
            let up = slideProbe(-1, here);
            if (up.moved) {
                if (!room.tailAt) room.tailAt = Date.now();
                patrolTailAt = Date.now();
                patrolInitial = false;
                log("到关注流边界了（下滑两次翻不动、上滑能翻），实际只有 " + order.length + " 间，结束巡查");
                dir = -1;
                break;
            }
            log("⚠ 上下都翻不动（被弹窗/遮罩挡住？），这次不算边界，60 秒后再试探房");
            room.tailProbeAt = Date.now() + 60000;
            break;
        }
        syncOrder(pr.name, 1);
    }
    if (!allTargetKeywordsMatched() && activeTargetCount() < maxTargetCount() && !patrolTailAt) {
        // 巡查被打断（有房快开奖 / 被遮罩挡住）→ 交给主循环续扫，别让「设 5 间只登记 2 间」烂尾
        lastPatrolAt = 0;
        patrolRetryAt = 0;
        log("巡查暂告一段落：已登记 " + order.length + "/" + maxN +
            " 间，剩下的由主循环继续找（不跟开奖抢时间）");
    } else {
        patrolInitial = false;
        log("巡查结束：本次实际登记 " + order.length + " 间（设定上限 " + maxN + " 间）");
    }
}

/**
 * 【v21】开局巡查入口：默认两趟法；配置里关掉就退回 v20 的边找边读。
 *
 * 两趟法解决的是「设 6 间只登记 3 间」：
 *   第一趟 12 秒拿全名单（order 从第一秒起就是真实的 6 格），
 *   第二趟 2.5 分钟读时间 —— 中途被开奖打断也不丢房间，
 *   而且 patrolStep 现在有 sweepDeepest 记着「扫到哪了」，不会再从 1 号房重新开始。
 */
function discoveryPhaseC(maxN) {
    // 【v21】开局可能停在关注列表（上一次跑完没人进房）：先进第一间再开始两趟。
    //   v20 的这个分支写在循环体里，两趟法没有循环，所以必须提到最前面。
    if (isLiveList()) {
        let enteredT = false;
        if (hasTargetFilter()) {
            let kws0 = getTargetKeywords();
            for (let ki = 0; ki < kws0.length; ki++) {
                if (enterFromListByName(kws0[ki], 9000)) { enteredT = true; break; }
            }
        }
        if (!enteredT) {
            log("开局停在关注列表 → 先进第一间直播间");
            enteredT = enterFirstLiveCard();
        }
        if (!enteredT) {
            let n0 = countLiveCards(2);
            log("开局：列表页扫到的「正在直播」卡片数：" + n0);
            if (n0 === 0) finishNoRooms("关注列表里已没有正在直播的房间");
            return;
        }
        pauseSleep(1500);
    }
    if (!storage.get("twoPassScan", true)) {
        log("开局巡查：边找边读（两趟法已在配置里关闭）");
        discoveryInterleaved(maxN);
        return;
    }
    nameSweep(maxN);
    if (isLiveList()) {
        log("两趟巡查：第一趟结束时掉到列表页 → 交给主循环重新进房");
        return;
    }
    if (order.length === 0) {
        log("两趟巡查：一间房名都没读到 → 回退到边找边读");
        discoveryInterleaved(maxN);
        return;
    }
    timeSweep(maxN);
    if (!allTargetKeywordsMatched() && activeTargetCount() < maxTargetCount() && !patrolTailAt) {
        lastPatrolAt = 0;
        patrolRetryAt = 0;
        log("两趟巡查结束：已登记 " + order.length + "/" + maxN +
            " 间，剩下的由主循环继续找（不跟开奖抢时间）");
    } else {
        patrolInitial = false;
        log("两趟巡查结束：本次实际登记 " + order.length + " 间（设定上限 " + maxN + " 间）");
    }
}

function mainLoop() {
    let maxN = maxTargetCount();
    let idleMin = parseInt(storage.get("maxIdleMin", 40), 10) || 40;
    let idleMs = idleMin * 60 * 1000;

    log("=== 开始巡查：最多 " + maxN + " 个房间，" +
        (storage.get("immediateJoin", true) ? "进房即报名" : ("报名窗口 " + storage.get("joinMinSec", 40) + "~" + storage.get("joinMaxSec", 55) + "s")) +
        "，滑动 " + swipePctCfg() + "%/" + cfgNum("swipeMs", 150, 60, 900) + "ms ===");
    // 【v20】把「找房间」的当前策略写进日志：以后「怎么只登记了 N 间」先看这一行。
    log("找房策略：开局一定找满 " + maxN + " 间（有房快开奖时先回去，事后再接着找）；" +
        "中途自动补找：" + (storage.get("autoDiscover", true) ? "开" : "关"));

    lastFoundBagGlobalAt = Date.now();

    if (isLiveList()) {
        let entered0 = false;
        if (hasTargetFilter()) {
            let kwsInit = getTargetKeywords();
            for (let ki = 0; ki < kwsInit.length; ki++) {
                if (enterFromListByName(kwsInit[ki], 9000)) { entered0 = true; break; }
            }
        }
        if (!entered0) {
            log("当前在「正在直播」列表，进入第 1 个直播间");
            enterFirstLiveCard();
        }
        pauseSleep(1500);
    }

    let t0 = readTitle();
    if (t0 && (feedUiHit(false) || isProfilePage(false) || isFollowListPage(false) || isLiveList())) {
        t0 = "";
    }
    if (t0) {
        syncOrder(t0, 1);
        let r0 = getOrCreateRoom(t0, curPos);
        if (r0 && !hasTargetFilter()) {
            r0.isTarget = true;
            r0.pinnedTarget = true;
        }
        log("起始房间: " + t0 + (isTargetSlot(r0) ? "（目标1）" : "（路标起点）"));
    } else if (feedUiHit(true) || isProfilePage(true) || isFollowListPage(true) || hasMainBottomMeTab(true)) {
        // 【v19/1分钟-2】开局停在推荐/直播Tab/个人主页/关注页 → 走 我→关注→直播中→第1个直播间
        log("⚠ 开局停在推荐/直播主页或关注页 → 先经 我→关注→直播中 进直播间");
        if (recoverToLiveList("开局定位")) {
            if (isLiveList()) enterFirstLiveCard();
            pauseSleep(800);
            let t1 = readTitle();
            if (t1) {
                syncOrder(t1, 1);
                getOrCreateRoom(t1, curPos);
                log("起始房间: " + t1);
            }
        }
    }

    // 关键：先巡查一遍，否则“总是去最近开奖房间”的策略会一开局就停在第 1 间不动
    if (!allTargetKeywordsMatched() && activeTargetCount() < maxTargetCount()) {
        // 【v19】还在推荐流里就别巡查：那里的上下滑是刷视频，越滑越远，
        //   而且每一屏都可能被当成「新房间」。交给主循环的定位自检去恢复。
        if (feedUiHit(false)) {
            log("⚠ 仍在推荐流，跳过开局巡查（不在推荐流里滑屏，避免误点/误记房间）");
        } else {
            discoveryPhaseC(maxN);
        }
    }

    compactOrder();
    wasOnLiveList = false;
    _listTickerHits = 0;
    needOrderResync = "";
    resyncFromTop = false;
    if (order.length >= 1) lastResyncAt = Date.now();
    resyncSuppressUntil = Math.max(resyncSuppressUntil, Date.now() + 10000);
    noteScriptRoom(isLiveList() ? "" : (readTitleNodeOnly() || curName));

    let stopCnt = 0;
    let guard = 0;
    let titleFail = 0;
    let loadingStreak = 0;
    let noRoomStreak = 0;   // 【v9】列表页连续点不进直播间的次数
    let clearResultStreak = 0;   // 【v41】同房连续触发清结果弹窗熔断计数
    let lastClearResultRoom = "";
    let lastPauseLogAt = 0;
    // 【v19】位置自检：读不到店名从什么时候开始 / 已经自救了几次
    let titleBlankSince = 0;
    let lostRecoverCnt = 0;

    while (true) {
        waitIfPaused();
        guard++;
        if (guard > 200000) { log("循环次数过多，安全停止"); break; }

        // 【v9】该收尾了就直接退，别卡在下面的「等抖音前台」里
        if (stopReason) break;

        // 0) 必须停在抖音前台，否则会把 AutoJs 或别的 App 的文字当成房间名
        if (!isDouyinForeground()) {
            if (!leftDouyinAt) {
                leftDouyinAt = Date.now();
                lastFgRoom = curName || "";
            }
            if (Date.now() - lastPauseLogAt > 5000) {
                lastPauseLogAt = Date.now();
                log("当前不在抖音前台，暂停读屏，等待切回…");
            }
            pauseSleep(800);
            continue;
        }
        if (leftDouyinAt > 0) {
            let awayMs = Date.now() - leftDouyinAt;
            leftDouyinAt = 0;
            if (awayMs >= 3000 && order.length >= 2 && !pendingFgReturnRoom) {
                pendingFgReturnRoom = lastFgRoom || "__ANY__";
            }
        }

        // 【v10】顺手处理「抖音月付」半屏弹窗：若当前有手动按钮指令在排队，先放行不跑 OCR
        if (!manualPending()) monthPayGuard(1200);

        // 【v11】手动指令的超时清理：读不到店名、或一直卡在别处时，
        //   挂着的指令会让阻塞函数一直提前收手 —— 15 秒还没轮到执行就丢掉。
        if (manualReq && Date.now() - manualReqAt > 15000) {
            log("[手动] 指令超时未执行，丢弃：" + manualLabel(manualReq));
            toast("手动指令超时，已取消");
            manualReq = "";
        }

        // 【v11】手动「上 / 下」：比任何调度都优先，先切房，再谈策略。
        //   放在读店名之前：就算当前标题读不到，人也应该能靠按钮翻走。
        if (manualReq === "prev" || manualReq === "next") {
            let cmd0 = manualReq;
            manualReq = "";
            doManualNav(cmd0 === "next" ? 1 : -1);
            continue;
        }

        // 【v12】手动「自」：同样放在读店名之前 —— 它靠 travelTo 自己找路，
        //   当前房标题读不出来时也应该能用（这恰恰是最需要它的时候）。
        if (manualReq === "auto") {
            manualReq = "";
            doManualAuto();
            continue;
        }

        // 【v33】手动「序」：随时一键从头重整物理顺序（保留已报名/开奖时间，不重启）
        if (manualReq === "select") {
            manualReq = "";
            doManualSelect();
            singleEmptySince = 0;
            continue;
        }

        if (manualReq === "resync") {
            manualReq = "";
            resyncRoomOrder(false, "手动点击「序」", maxN);
            titleFail = 0;
            titleBlankSince = 0;
            singleEmptySince = 0;
            continue;
        }

        // 【v33】待执行的自动重整（例如经列表重进 / 连续 2 次转场失败）
        if (tryRunPendingOrderResync(maxN)) {
            titleFail = 0;
            titleBlankSince = 0;
            continue;
        }

        // 0.5) 房间列表去重（防止同一间房被写成两条，越滑越乱）
        dedupeOrder();

        // 0.6) 超时守护
        if (Date.now() - lastFoundBagGlobalAt > idleMs) {
            log("连续 " + idleMin + " 分钟没有目标福袋，结束运行");
            if (storage.get("autoHome", false)) { try { home(); } catch (e) { } }
            break;
        }

        // 1) 当前房间
        let here = readTitle();
        // 【v19】读到「没见过的标题」时多问一句：这屏是不是推荐流？
        //   推荐流的视频文案也可能像店名（比如「户外钓鱼日常」），一旦认了就会凭空造出一个房间，
        //   然后在这间假房里找福袋、滑屏。已知房间不做这一步，正常巡查零开销。
        if (here && !findRoomByName(here) && (feedUiHit(false) || isProfilePage(false) || isFollowListPage(false) || hasMainBottomMeTab(false))) {
            log("⚠ 读到标题「" + shortName(here) + "」，但画面是主页/推荐流/我/关注页 → 不认它、不新建房间");
            here = "";
        }
        // 【v23】标题读成了店铺标签/功能入口（团购 / 6年老店 / 讲解中）→ 当「读不到」处理。
        //   不这样做的话，会在这屏老老实实等满 16 秒袋、开窗、报名、赶开奖 —— 全是白烧，
        //   而且会把 order 的物理顺序搅乱（22:46 那次「已登记的房被当成新房」就是这么来的）。
        if (here && !findRoomByName(here) && isJunkTitleLabel(here)) {
            let nowJ = Date.now();
            if (nowJ - lastJunkTitleLogAt > 30000) {
                lastJunkTitleLogAt = nowJ;
                log("⚠ 标题读成「" + here + "」（像店铺标签/功能入口）→ 不认它、不在这屏等袋");
            }
            here = "";
        }
        // 【v33】切出抖音重返换房 / 暂停或运行中曾落回列表再进房 → 立刻原地重整顺序，保住原有进度
        if (here) {
            if (pendingFgReturnRoom) {
                let prevFg = pendingFgReturnRoom;
                pendingFgReturnRoom = "";
                if ((prevFg === "__ANY__" || !sameShop(here, prevFg)) &&
                    order.length >= 2 && Date.now() - lastResyncAt > 45000 && !needOrderResync) {
                    needOrderResync = "重返抖音后当前房变化（" +
                        (prevFg === "__ANY__" ? "重启/切换" : shortName(prevFg)) + " → " + shortName(here) + "）";
                    resyncFromTop = false;
                }
            }
            if (wasOnLiveList) {
                wasOnLiveList = false;
                _listTickerHits = 0;
                let sameExpected = !!(expectedCurRoom && sameShop(here, expectedCurRoom));
                let knownAligned = !!(indexInOrder(here) !== -1 && (curPos < 0 || sameShop(order[curPos], here) || sameExpected));
                if (!sameExpected && !knownAligned && order.length >= 2 && Date.now() >= resyncSuppressUntil &&
                    Date.now() - lastResyncAt > 90000 && !needOrderResync) {
                    needOrderResync = "检测到经关注列表返回直播间";
                    resyncFromTop = false;
                }
            }
            if (needOrderResync && tryRunPendingOrderResync(maxN)) {
                titleFail = 0;
                titleBlankSince = 0;
                continue;
            }
        }
        if (!here) {
            titleFail++;
            // 【v19】「读不到店名已经多久了」计时器：只在 !here 时累加，读到就清零。
            //   v18 没有这个计时器，于是推荐流里可以连打 89 条「稍等重读」，白等 17 分钟。
            if (!titleBlankSince) titleBlankSince = Date.now();
            if (isLiveList()) {
                titleBlankSince = 0;
                log("回到直播列表，重新进入");
                // 【v9】进不去要计数。v8 是「点 5 个点位 → 失败 → 等 1.5 秒 → 再点」，
                //   关注列表里一间直播都没有时，这里会永远点空白处，永远退不出去。
                if (enterFirstLiveCard()) {
                    noRoomStreak = 0;
                    titleFail = 0;
                    if (order.length >= 2 && Date.now() >= resyncSuppressUntil && Date.now() - lastResyncAt > 45000) {
                        needOrderResync = "退回直播列表并重进第1间";
                        resyncFromTop = true;
                        log("🔄 检测到非下播路径回列表重进第1间 → 准备自动重整房间顺序");
                    }
                    pauseSleep(1500);
                    continue;
                }
                noRoomStreak++;
                log("列表里没点进任何直播间（连续 " + noRoomStreak + " 次）");
                if (noRoomStreak >= 2) {
                    let nLive = countLiveCards(2);
                    log("列表页扫到的「正在直播」卡片数：" + nLive);
                    if (nLive === 0) {
                        finishNoRooms("关注列表里已没有正在直播的房间");
                        break;
                    }
                    noRoomStreak = 0;
                }
                pauseSleep(3000);
                continue;
            }
            if (feedUiNodeFast().hit || isProfilePage(false) || isFollowListPage(false) || hasMainBottomMeTab(false)) {
                log("⚠ 当前落入抖音主页/推荐流/我/关注页 → 立即经 我→关注→直播中 回直播列表");
                if (recoverToLiveList("主循环节点识别脱离直播间")) {
                    titleBlankSince = 0;
                    lostRecoverCnt = 0;
                    pauseSleep(500);
                    continue;
                }
            }
            if (detectProductOverlay(loadingStreak >= 1)) {
                escapeProductOverlay("读不到店名·商品页");
                loadingStreak = 0;
                titleFail = 0;
                titleBlankSince = 0;
                continue;
            }
            if (isEndedPageFast()) {
                let rEF = escapeEndedPage(curName ? findRoomByName(curName) : null, "");
                if (rEF === "OK" || rEF === "LIST") {
                    loadingStreak = 0;
                    titleFail = 0;
                    titleBlankSince = 0;
                    pauseSleep(800);
                    continue;
                }
            }
            if (isLoadingScreen()) {
                loadingStreak++;
                if (loadingStreak <= 3) { pauseSleep(1500); continue; }
                log("⚠ 黑屏等待已达 " + loadingStreak + " 次，跳过等待转入自救检查");
            } else {
                loadingStreak = 0;
            }
            if (titleFail < 4) { pauseSleep(500); continue; }
            titleFail = 0;
            // 先排除“弹窗挡住/动画没结束”，绝不在直播间里误点右上角那个 X（若正排队手动「验」，先放行不替人关窗）
            if (!manualPending() && popupStillOpen()) {
                log("读不到店名但检测到弹窗，先关弹窗");
                closePopupSmart(false);
                pauseSleep(500);
                continue;
            }
            if (isEndedPage(true)) {
                let rE = escapeEndedPage(curName ? findRoomByName(curName) : null, "");
                if (rE === "OK" || rE === "LIST") {
                    titleFail = 0;
                    titleBlankSince = 0;
                    pauseSleep(800);
                    continue;
                }
            }

            let ck = pageLooksEnded();
            if (ck) ck = confirmRoomClosed();
            if (ck) {
                let nmC = readEndedName();
                let rc = nmC ? findRoomByName(nmC)
                    : (isEndedPageFast() ? null : (curName ? findRoomByName(curName) : null));
                let rE2 = escapeEndedPage(rc || (curName ? findRoomByName(curName) : null), "", dir, ck);
                if (rE2 === "OK" || rE2 === "LIST") {
                    titleFail = 0;
                    titleBlankSince = 0;
                    pauseSleep(800);
                    continue;
                }
                if (rc) markRoomClosed(rc, ck);
                else log("检测到「" + ck + "」但读不出店名 → 不删房间，直接退回列表");
                ensureLiveList();
                pauseSleep(1200);
                continue;
            }
            if (!isLiveList()) {
                // 【v10】标题读不到时先怀疑月付弹窗：它会压暗整屏，店名 OCR 直接失效。
                //   实机里就是它让脚本卡在「稍等重读」里 90 秒，错过了两个开奖。
                if (monthPayGuard(0)) { pauseSleep(700); continue; }

                // 【v19】① 先认「推荐流」：这是最快、最确定的一条「我不在直播间」的证据。
                //   命中就立刻自救，不再打「稍等重读」—— 在推荐流里重读一万次也读不到店名。
                if (feedUiHit(false)) {
                    log("⚠ 当前画面是推荐流（顶部 tab / 右侧互动栏）→ 不在任何直播间，立刻自救");
                    if (recoverToLiveList("主循环识别到推荐流")) {
                        titleBlankSince = 0;
                        lostRecoverCnt = 0;
                        pauseSleep(900);
                        continue;
                    }
                    lostRecoverCnt++;
                    titleBlankSince = Date.now();
                    if (lostRecoverCnt >= 6) {
                        log("⚠ 连续 6 次从推荐流回不来，停止运行（绝不盲点，避免误点券/关掉直播间）");
                        break;
                    }
                    pauseSleep(2000);
                    continue;
                }

                // 【v19】② 不是推荐流、也没有弹窗，但已经很久读不到店名 → 定时自救。
                //   典型场景：卡在店铺页/商品页浮层、直播间正在切下一个主播、
                //   或者抖音自己弹了个认不出来的全屏页。18 秒足够区分「渲染慢」和「真出不来」。
                let lostLimitMs = cfgNum("lostRecoverSec", 18, 8, 60) * 1000;
                let lostMs = Date.now() - titleBlankSince;
                if (lostMs >= lostLimitMs) {
                    lostRecoverCnt++;
                    log("⚠ 已连续 " + Math.round(lostMs / 1000) + " 秒读不到店名（第 " +
                        lostRecoverCnt + " 次自救）→ 回关注页重进");
                    if (recoverToLiveList("连续读不到店名")) {
                        titleBlankSince = 0;
                        lostRecoverCnt = 0;
                        pauseSleep(800);
                        continue;
                    }
                    titleBlankSince = Date.now();
                    if (lostRecoverCnt >= 6) {
                        log("⚠ 连续 6 次自救都回不到直播间，停止运行（绝不盲点，避免误点券/关掉直播间）");
                        break;
                    }
                    pauseSleep(1500);
                    continue;
                }

                log("标题暂时读不到，但还在直播间里，稍等重读（不点 X）");
                pauseSleep(1500);
                continue;
            }
            log("确认在直播列表页，重新进入");
            enterFirstLiveCard();
            pauseSleep(1200);
            continue;
        }
        titleFail = 0;
        loadingStreak = 0;
        titleBlankSince = 0;
        lostRecoverCnt = 0;
        // 【v29】若画面已是推荐流/关注流而误读到视频标题，不入册、直接自救
        if (indexInOrder(here) === -1 && feedUiHit(false)) {
            recoverToLiveList("主循环见疑似推荐流标题");
            pauseSleep(900);
            continue;
        }
        if (handleManualRoomArrivalIfAny(here)) {
            clearResultStreak = 0;
        }
        let room = getOrCreateRoom(here, curPos);
        if (!sameShop(here, lastClearResultRoom)) {
            lastClearResultRoom = here;
            clearResultStreak = 0;
        }
        // getOrCreateRoom 会把「重新开播」的房恢复成正常状态，所以这里只可能是
        // 窗口期内的极端情况；防御一下，别对已下播的房做任何状态写入。
        if (room.closed) { pauseSleep(400); continue; }

        // 【1分钟版】非目标路标房：直接跳过等袋与报名，路由回目标房（手动值守期间除外）
        if (!isTargetSlot(room)) {
            singleEmptySince = 0;
            if (manualReq === "verify") {
                manualReq = "";
                doManualVerify(room, { fromUser: true });
                let vhSkip = cfgNum("verifyHoldSec", 0, 0, 30);
                manualHoldUntil = vhSkip > 0 ? (Date.now() + vhSkip * 1000) : 0;
                continue;
            }
            if (Date.now() < manualHoldUntil || Date.now() < patrolHoldUntil) {
                updateFloaty("路过 " + shortName(room.name) + "(点选可设)");
                pauseSleepManual(800);
                continue;
            }
            let decSkip = chooseNext(room);
            let rushSecS = cfgNum("rushDrawSec", 75, 20, 120);
            if (shouldDiscoverUnreadFirst(room, decSkip, maxN, rushSecS, Math.max(rushSecS + 20, 95))) {
                let psS = patrolStep(room, maxN);
                if (psS === "MOVED") continue;
            }
            if (decSkip.action === "GO" || decSkip.action === "RESCAN") {
                log("路过非目标「" + shortName(room.name) + "」→ 回到目标「" + shortName(decSkip.room.name) + "」");
                let okSk = travelTo(decSkip.room.name);
                noteTravelOutcome(okSk, decSkip.room.name);
                if (!okSk && decSkip.room) decSkip.room.navFailUntil = Date.now() + 25000;
                continue;
            }
            let fbTgt = activeTargetRooms()[0];
            if (fbTgt && !sameShop(fbTgt.name, room.name)) {
                travelTo(fbTgt.name);
                continue;
            }
            pauseSleepManual(900);
            continue;
        }

        // 【v11】手动「验」：在当前房开福袋弹窗，用弹窗里的「后开奖」校正时间。
        //   必须放在读到店名之后 —— 只有确认了「画面这间 = room」，写回去的时间才是这间的。
        if (manualReq === "verify") {
            manualReq = "";
            doManualVerify(room, { fromUser: true });
            // 【1分钟-2】默认 verifyHoldSec=0：验完立刻交回主循环调度；填 >0 时按设定秒数驻留
            let vh = cfgNum("verifyHoldSec", 0, 0, 30);
            manualHoldUntil = vh > 0 ? (Date.now() + vh * 1000) : 0;
            continue;
        }

        // 1.4) 【v17】这一屏还是直播间吗？
        //   实机事故：点福袋误点进「店铺主页」半屏浮层，浮层顶部照样显示店名 → readTitle 读得到、
        //   sameShop 也通过，脚本以为还在本房，继续在浮层里点，最后点出「抖音月付」弹窗并卡死。
        //   直播间的「说点什么…」输入框和右下角「点赞」是浮层里没有的，用它做锚点。
        //   命中不了时先怀疑「被弹窗盖住」，弹窗清完还找不到才计一次可疑；
        //   连续 3 次（约 2 秒）都找不到才按返回 —— back 在直播间会退掉整间房，不能手快。
        if (!liveRoomUiHit()) {
            if (detectProductOverlay(true)) {
                escapeProductOverlay("主循环检测到商品浮层");
                overlayMiss = 0;
                popupCloseFailStreak = 0;
                continue;
            }
            monthPayGuard(0);
            if (popupStillOpen(true) || isFudaiPopupOpenFast()) {
                let closedOk = closePopupSmart(true, true);
                if (closedOk) {
                    popupCloseFailStreak = 0;
                    overlayMiss = 0;
                    pauseSleep(500);
                    continue;
                }
                popupCloseFailStreak++;
                log("⚠ 残留弹窗第 " + popupCloseFailStreak + " 次未关掉，防卡死退避");
                if (popupCloseFailStreak >= 2 && !isLiveList() && !feedUiHit(true) &&
                    Date.now() - lastBackNavAt > 2500) {
                    lastBackNavAt = Date.now();
                    try { back(); } catch (e) { }
                    pauseSleep(750);
                }
                if (popupCloseFailStreak >= 4) {
                    popupCloseFailStreak = 0;
                    recoverToLiveList("弹窗连续关闭失败自救");
                    pauseSleep(800);
                }
                overlayMiss = 0;
                pauseSleep(500);
                continue;
            }
            overlayMiss++;
            log("⚠ 没找到直播间的「说点什么 / 点赞」（第 " + overlayMiss + " 次）" +
                "｜当前标题:" + (here ? String(here).slice(0, 8) : "读不到"));
            if (overlayMiss >= 3 && Date.now() - lastOverlayBackAt > 5000 &&
                Date.now() - lastBackNavAt > 4500 &&
                Date.now() - lastArriveAt > 6000) {
                lastOverlayBackAt = Date.now();
                if (isEndedPage(true)) {
                    overlayMiss = 0;
                    popupCloseFailStreak = 0;
                    escapeEndedPage(room, "");
                    pauseSleep(800);
                    continue;
                }
                if (isLiveList() || feedUiHit(true)) {
                    log("⚠ 找不到直播间输入框，但当前像列表/推荐流 → 不按返回，走位置自救");
                    overlayMiss = 0;
                    popupCloseFailStreak = 0;
                    recoverToLiveList("无输入框且不在直播间");
                    pauseSleep(900);
                    continue;
                }
                log("⚠ 判定不在直播间（多半点开了店铺页/商品页）→ 按返回键退出浮层");
                lastBackNavAt = Date.now();
                try { back(); } catch (e) { }
                pauseSleep(900);
                overlayMiss = 0;
                popupCloseFailStreak = 0;
                continue;
            }
            pauseSleep(400);
            continue;
        }
        overlayMiss = 0;
        popupCloseFailStreak = 0;
        dismissCommentActionMenuIfOpen();

        // 1.5) 【v7】「专门来登记时间」的到访结算：
        //   读到时间 → 成功，清标记；等了 20 秒还是没有袋 → 失败，冷却 timeGapCoolSec 秒。
        //   旧版没有这个结算，读了不到就回原房，45~90 秒后又被派来，于是 2↔3 号房来回滑。
        if (room.visitPurpose === "timegap" && room.timeGapTriedAt > 0) {
            let waited = Date.now() - room.timeGapTriedAt;
            if (room.endAt > Date.now() + 8000) {
                room.visitPurpose = "";
                room.timeGapFailCnt = 0;
                room.lastTimeLogAt = Date.now();
                log("[" + room.name + "] 时间登记成功 " + fmtSec((room.endAt - Date.now()) / 1000));
            } else if (waited > 24000 && !(room.hasBag || room.bagState === "SEEN")) {
                room.visitPurpose = "";
                markTimeGapFail(room, "来了 " + Math.round(waited / 1000) + " 秒仍没看到福袋");
            }
        }

        // 2) 开奖结果（若已过门限/无时间但屏幕上仍亮着结果/券杯弹窗，先核实确为弹窗再清，绝不盲点底部弹幕）
        let rr = handleResult(room, false);
        if (rr === "NONE" && !hasLiveInputQuick() && !isPinkCheckSuppressed(null, false) && findPinkButton()) {
            let clr = clearBlockingResultPopup(room, true);
            if (clr === "TIMEBUG") { clearResultStreak = 0; continue; }
            if (clr === "WIN" || clr === "LOSE" || clr === "COUPON") { clearResultStreak = 0; rr = clr; }
            else if (clr === "CLEARED") {
                clearResultStreak++;
                if (clearResultStreak < 2) {
                    log("[" + room.name + "] 已先清掉残留的结果/券弹窗，继续巡查");
                    continue;
                }
                let pbStuck = findPinkButton();
                if (pbStuck) recordFalsePinkCheck(room, pbStuck);
                clearResultStreak = 0;
                log("[" + room.name + "] 连续清窗后仍疑似底图干扰 → 6秒内跳过清窗，直接读福袋");
            } else {
                clearResultStreak = 0;
            }
        } else {
            clearResultStreak = 0;
        }
        if (rr === "TIMEBUG") {
            // 【v23】时间异常：markTimeBug 已经把这间房挂上 120 秒冷却、清了时间。
            //   这里什么都不用做（不要 resetRoomBag、不要 postDrawRefresh）——
            //   直接回循环顶部，chooseNext 会把人送去别的房。
            continue;
        }
        if (rr !== "NONE") {
            log("[" + room.name + "] 结果: " + rr + "，继续巡查");
            resetRoomBag(room);
            let pdrOk = postDrawRefresh(room);
            if (!pdrOk && room.bagState === "REVISIT") {
                let rushAfter = urgentDrawRoom(room, Math.max(60, cfgNum("rushDrawSec", 45, 20, 120) + 15));
                if (rushAfter) {
                    log("⚡ 赶开奖直走：前往 " + shortName(rushAfter.room.name) + "（剩 " + fmtSec(rushAfter.rem) + "）");
                    let okRushAfter = travelTo(rushAfter.room.name);
                    noteTravelOutcome(okRushAfter, rushAfter.room.name);
                    if (!okRushAfter) rushAfter.room.navFailUntil = Date.now() + 20000;
                }
            }
            continue;
        }

        // 2.5) 【v5/v39】别房低于赶开奖阈值且现在动身赶得上 → 本房连袋都不读，立刻走
        if (Date.now() >= (room.rushFailUntil || 0)) {
            let rush = urgentDrawRoom(room, cfgNum("rushDrawSec", 75, 20, 120));
            if (rush) {
                log("[" + room.name + "] " + shortName(rush.room.name) + " 只剩 " + fmtSec(rush.rem) +
                    "，立刻赶过去守开奖（本房的新袋稍后回访）");
                // 本房袋已结束（刚开奖/已过点）才挂「待回访」；还挂着未来的袋就别动它的状态
                if (!(room.endAt > Date.now())) markNeedRevisit(room, "赶去另一间开奖");
                if (travelTo(rush.room.name)) continue;
                room.rushFailUntil = Date.now() + 12000;
                log("赶场失败（滑不过去），先留在本房，12 秒后再试");
            }
        }

        // 3) 读左上角福袋（别的房间马上要开奖时只做短探测，绝不在这里耗 12 秒）
        let urgentOther = urgentDrawRoom(room, Math.max(cfgNum("rushDrawSec", 75, 20, 120) + 5, 80));
        // 本房已报名且 40 秒内开奖 → 也别再等 12 秒渲染了，直接进锁房；
        // 【v5】没报名但 12 秒内就要开奖也走短探测：这时候扫袋已经没意义，等开奖就对了。
        let remSelf = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : -1;
        // 【v34】必须要求 room.endAt > 0，防 endAt=0 时 remSelf=-1 命中 (-1 <= 40 && -1 > -15) 错把等袋压成 2 秒
        let selfSoon = (room.isJoined && room.endAt > 0 && remSelf <= 40 && remSelf > -15) || (remSelf > 0 && remSelf <= 12);
        let bagWait = 0;
        if (urgentOther || selfSoon) bagWait = 1500;
        else if (remSelf > 0 && remSelf <= 40) bagWait = 6000;   // 没报名但本房快到点：别等满 12 秒
        // 【1分钟-2】刚手动点「验」校完本房：不再重复进 waitBagInRoom 耗时等待，单帧快扫后立即交给调度
        let justVerified = !!(room.lastManualVerifyAt && (Date.now() - room.lastManualVerifyAt) < 3000 &&
            room.endAt > Date.now() + 5000 && room.endAtSrc === "popup" && room.prizeOK !== null);
        // 【合】弹窗时间与奖品已验妥且距进窗仍充裕的守房：单帧快检袋身，不再每次空耗 4 秒等袋
        let settledWaiting = !!(room.endAtSrc === "popup" && room.prizeOK !== null &&
            remSelf > Math.max(joinWindowOf(room) + 18, 68) &&
            (!room.isJoined || isRoomBagVerified(room)) && !room.visitPurpose);
        let bag = (justVerified || settledWaiting) ? findFudai(true, 0) : waitBagInRoom(room, bagWait);
        let bagSnap = null;
        if (bag) {
            singleEmptySince = 0;
            lastFoundBagGlobalAt = Date.now();
            bagSnap = snapshotBagState(room);
            let confirmedNow = hasBagConfirmEvidence(bag);
            let newlySeen = applyDetectedBagState(room, bag);
            if (newlySeen) log("[" + room.name + "] 左上角检测到有袋 (" + bag.src + ") → 准备开窗读时间");
            else if (!confirmedNow && !(room.endAt > Date.now() + 5000 && room.endAtSrc === "popup")) {
                log("[" + room.name + "] 扫到疑似福袋色块(" + bag.src + " x=" + Math.round(bag.x / W * 100) + "% y=" +
                    Math.round(bag.y / H * 100) + "%) → 先开窗核实（暂不标有袋）");
            }

            // 【v39】守房单次验证：同一福袋只开窗核实一次，确认「已报名 + 弹窗时间」后不再按间隔反复重开
            if (!isRoomBagVerified(room) && room.isJoined && room.endAt > Date.now() && !manualPending()) {
                let remV = (room.endAt - Date.now()) / 1000;
                let minRemV = cfgNum("verifyMinRemainSec", 30, 10, 120);
                let sinceJoin = Date.now() - (room.joinedAt || 0);
                if (remV > minRemV && sinceJoin > 4000 &&
                    (!room.verifyFailAt || Date.now() - room.verifyFailAt > 15000)) {
                    let opV = ensurePopupOpen(room, bag);
                    if (opV === "DRAW_SETTLED") continue;
                    if (opV !== "OK") {
                        room.verifyFailAt = Date.now();
                    } else {
                        let vrV = verifyJoinedPopupState(room, bag);
                        let dV = vrV.detail;
                        if (vrV.state === "TODO") {
                            log("\u26a0 [" + room.name + "] 守房单次验证：红按钮/未达成仍在 → 原地补报");
                            room.isJoined = false;
                            room.joinedAt = 0;
                            room.verifiedBagKey = "";
                            room.flowCount = Math.max(0, (room.flowCount || 0) - 1);
                            if (joinFlow(room, bag, dV)) continue;
                            closePopup();
                            room.verifyFailAt = Date.now();
                            room.nextJoinTryAt = Date.now() + 25000;
                        } else if (vrV.state === "DRAW_ENDED") {
                            closePopup();
                            if (room.endAt > Date.now() + 3000) {
                                markTimeBug(room, "守房验证：弹窗已「开奖结束」，但左上角还有袋");
                            } else {
                                handleResult(room, true);
                            }
                            continue;
                        } else if (vrV.state === "JOINED") {
                            let ttV = (dV && dV.isFudai) ? readPopupTimeRetry(room, bag, dV) : { sec: 0 };
                            if (ttV.sec > 0) {
                                applyPopupTime(room, ttV.sec);
                                log("[" + room.name + "] 守房单次验证通过：已报名，时间同步为 " +
                                    fmtSec((room.endAt - Date.now()) / 1000));
                            } else {
                                log("[" + room.name + "] 守房单次验证通过：已报名（时间沿用原值）");
                            }
                            room.joinWeak = false;
                            room.joinProof = "strong";
                            if (room.endAtSrc === "popup") markRoomBagVerified(room);
                            else room.verifyFailAt = Date.now();
                            closePopup();
                        } else {
                            log("[" + room.name + "] 守房验证弹窗文字未读全且无红按钮 → 暂保留已报名状态");
                            room.verifyFailAt = Date.now();
                            closePopup();
                        }
                    }
                }
            }

            // 奖品/弹窗时间补齐（若本轮判完可立即报名，直接保留原弹窗交给 joinFlow，不关了重开）
            let willJoin = (!room.isJoined && !joinBlocked(room, Date.now()) &&
                Date.now() >= (room.timeBugUntil || 0) && storage.get("immediateJoin", true));
            if (!willJoin && (room.prizeOK === null || room.endAt <= Date.now() + 5000 || room.endAtSrc !== "popup")) {
                let prizeOptsM = { keepOpenForJoin: true };
                let okJ = judgeRoomPrize(room, bag, prizeOptsM);
                if (Date.now() < (room.timeBugUntil || 0)) {
                    room.visitPurpose = "";
                    continue;
                }
                if (okJ) {
                    if (room.endAt > Date.now() + 3000 && Date.now() - (room.lastTimeLogAt || 0) > 5000) {
                        room.lastTimeLogAt = Date.now();
                        log("[" + room.name + "] 弹窗时间已确认 " + fmtSec((room.endAt - Date.now()) / 1000));
                    }
                    if (prizeOptsM.keptDetail) {
                        let okKeepJoin = joinFlow(room, bag, prizeOptsM.keptDetail);
                        if (okKeepJoin) {
                            if (room.endAt > 0 && stayOrLeave(room)) continue;
                        } else {
                            room.nextJoinTryAt = Date.now() + 25000;
                            log("[" + room.name + "] 本次报名未成功，25 秒后再试，先离开以免耽误其它房");
                        }
                    }
                }
            }
        } else if (!justVerified) {
            // 【v11】这趟等袋是被浮窗按钮打断的（waitBagInRoom 提前返回 null）→
            //   「没袋」的结论不成立，别拿它改本房状态，交给手动指令先执行。
            if (manualPending()) continue;
            // 【v8/v41】等袋期间人把房间切走了 → 先校验位置（不污染旧房 lastCheckedAt），回顶部按真实房间重对齐。
            if (!stillInRoom(room, "等袋结论")) continue;
            room.lastCheckedAt = Date.now();
            // 【v7】专程来登记时间、等满 15 秒还是没袋 → 记失败并冷却 120 秒，
            //   这样就不会「回原房 45 秒后又来」形成来回滑。（被赶开奖打断的短探不算）
            if (!urgentOther && room.visitPurpose === "timegap" && room.timeGapTriedAt > 0 &&
                Date.now() - room.timeGapTriedAt > 15000) {
                room.visitPurpose = "";
                markTimeGapFail(room, "专程来登记时间，等了 " +
                    Math.round((Date.now() - room.timeGapTriedAt) / 1000) + " 秒仍没看到福袋");
            }
            if (!urgentOther) {
                // 胶囊已过开奖时间且看不到图标 → 本袋彻底结束，清状态
                if (room.endAt > 0 && Date.now() > room.endAt + 4000 && !room.isJoined) resetRoomBag(room);
                // 已报名的房：开奖早就过去了（>60 秒）又看不到任何福袋 → 状态也要清，
                // 否则它会一直挂着「已报名 + 过期时间」，以后这间房有新袋也不会去报。
                if (room.isJoined && room.endAt > 0 && Date.now() > room.endAt + 60000) {
                    log("[" + room.name + "] 开奖早已结束且无新袋，清掉「已报名」状态");
                    resetRoomBag(room);
                    room.bagState = "REVISIT";
                    room.noneUntil = Date.now() + 45000;
                }
                if (!room.isJoined) {
                    // 【v23 修⑦】这轮没扫到袋，但「袋还在未来 1 分钟以上」→ 不当成没袋。
                    //   实机 19:56:34 刚写进「新福袋已出现 14:48」，19:56:40 就因为下一轮没扫到
                    //   标了「待回访新福袋（刚开过奖）」，于是一间还有 14 分钟的房被丢下不管。
                    //   袋在弹窗淡出 / 活动横幅盖住时漏扫一两轮是常态，不能拿它改状态。
                    if (room.endAt > Date.now() + 60000) {
                        let lgT = Date.now();
                        if (lgT - (room.lastGhostBagLogAt || 0) > 30000) {
                            room.lastGhostBagLogAt = lgT;
                            log("[" + room.name + "] 这轮没扫到袋，但「" +
                                fmtSec((room.endAt - Date.now()) / 1000) + "」的袋还在，不当成没袋");
                        }
                    } else if (room.drewAt && Date.now() - room.drewAt < 15 * 60000) {
                        // 刚开过奖：挂「待回访新福袋」，45 秒后调度器会优先回来补抓
                        markNeedRevisit(room, "刚开过奖");
                    } else if (room.visitCount >= 2) {
                        room.bagState = "NONE";
                        room.noneUntil = Date.now() + 90000;
                        room.hasBag = false;
                        room.needTime = false;
                    } else {
                        room.bagState = "UNKNOWN";
                    }
                }
            }
            updateFloaty("无福袋:" + shortName(room.name));
        }

        // 【v10】专程来「登记时间」的这趟，走完窗口还是没时间 → 先就地重开弹窗再读一次，
        //   仍不行才记失败、冷却 timeGapCoolSec 秒（【v16】不再死写 120 秒）。
        //   以前只有「没看到袋」那一支会记失败；「看到袋但倒计时读不出来」这一支什么都不做，
        //   而已经报名的房又不会再走 joinFlow（那里才会写 timeGapFailAt），
        //   于是 pickTimeGapRoom 的 20 秒门槛一到又派过来，5 秒又走，无限循环。
        if (room.visitPurpose === "timegap" && room.timeGapTriedAt > 0 &&
            !(room.endAt > Date.now() + 8000)) {
            let tgWaited = Date.now() - room.timeGapTriedAt;
            if (tgWaited > 15000) {
                let tgBaggy = !!(room.hasBag || room.needTime || room.bagState === "SEEN");
                // 【v16 C】有袋但时间没读到 → 先在本房关窗重开一次（约 3~4 秒）。
                //   实机里这类失败同一间房隔一分钟又能读到，说明不是格式问题，而是弹窗卡旧帧 /
                //   倒计时行晚渲染。重开能救回一半，比认输冷却 50 秒再跑一整趟划算得多。
                if (tgBaggy && !manualPending()) {
                    // 读到时间就算成功 —— 哪怕只剩 5 秒（马上要开奖），也该交给
                    // ⓞ 赶开奖 / ①b 留守去处理，不能再记成「读取失败」。
                    if (retryReadTimeOnSite(room)) { room.visitPurpose = ""; continue; }
                }
                room.visitPurpose = "";
                markTimeGapFail(room, "来了 " + Math.round(tgWaited / 1000) + " 秒仍没读到开奖时间（" +
                    (tgBaggy ? "有袋，倒计时没读出来" : "没看到福袋") + "）");
            }
        }

        // 4) 已报名 → 只有「本房就是最早开奖的那间」才锁房等开奖（否则继续去报别房）
        if (room.isJoined && room.endAt > 0) {
            let rem = (room.endAt - Date.now()) / 1000;
            if (rem > -15 && stayOrLeave(room)) continue;
        }

        // 5) 报名：默认「进房即报名」，读到目标福袋就报，不再等 40~55 秒窗口
        if (!room.isJoined && bag && room.prizeOK !== false && !joinBlocked(room, Date.now()) &&
            Date.now() >= (room.timeBugUntil || 0) && Date.now() >= (room.nextJoinTryAt || 0)) {
            let rem = room.endAt > 0 ? (room.endAt - Date.now()) / 1000 : -1;
            let ready;
            if (storage.get("immediateJoin", true)) ready = true;
            else ready = (rem > 0 && rem <= joinWindowOf(room) + 3);
            if (ready) {
                let okj = joinFlow(room, bag);
                if (okj) {
                    if (room.endAt > 0 && stayOrLeave(room)) continue;
                } else {
                    // 失败给 25 秒冷却，避免在同一间房里疯狂开弹窗
                    room.nextJoinTryAt = Date.now() + 25000;
                    log("[" + room.name + "] 本次报名未成功，25 秒后再试，先离开以免耽误其它房");
                }
            }
        }

        // 6) 决策下一站
        let dec = chooseNext(room);

        // 【v20】巡查续扫：只在「本来就没别的事可做」时找新房，绝不跟开奖抢时间。
        //   IDLE（没有任何已知目标）或 STAY 且剩得还多（>90 秒）→ 下滑一格；
        //   STAY 但本房根本没袋（rem<=1）→ 也可以走，但要分两种：
        //     · 刚开奖、新袋还没出来（REVISIT）→ 立刻走（实测钉住 61 秒就是这一支）；
        //     · 刚进来的新房还没看过两轮 → 先给 12 秒再扫一次，别把晚渲染的袋漏掉。
        //   patrolStep 内部还有「别房 45 秒内开奖 / 本房 65 秒内开奖 / 刚落地 3 秒 /
        //   手动值守」四道闸，任何一道成立都不会动。
        //   放在 chooseNext 之后而不是之前：先让调度把「该去哪间」算清楚，
        //   它要做正事（GO/RESCAN）就绝不插队。
        let rushSecM = cfgNum("rushDrawSec", 75, 20, 120);
        let exploreMarginM = Math.max(rushSecM + 25, 70);
        if (shouldDiscoverUnreadFirst(room, dec, maxN, rushSecM, exploreMarginM)) {
            let ps = patrolStep(room, maxN);
            if (ps === "MOVED") continue;
        }

        if (dec.action === "GO") {
            if (dec.why === "登记时间") {
                // 【v7】标记「这趟是专门来登记时间的」→ waitBagInRoom 给足 18 秒；
                //   读到时间就清，读不到就 timeGapFailAt 冷却 120 秒。
                dec.room.visitPurpose = "timegap";
                dec.room.timeGapTriedAt = Date.now();
                log("前往 " + shortName(dec.room.name) + " 登记开奖时间（最早开奖的还剩 " +
                    fmtSec(dec.budget || 0) + "，够来回；本趟最多等 " +
                    cfgNum("timeGapWaitSec", 18, 12, 40) + " 秒）");
            } else if (dec.why === "赶开奖") {
                log("⚡ 赶开奖：前往 " + shortName(dec.room.name) + " 剩 " + fmtSec(dec.rem) +
                    "（路程约 " + Math.round(dec.cost) + " 秒）");
            } else {
                log("前往 " + shortName(dec.room.name) + " 剩 " + fmtSec(dec.rem) +
                    (dec.rem <= 150 ? "（马上开奖，去守着）" : "（先过去等/去报名）"));
            }
            // travelTo 是同步的：到了才把「到访计时」重置，否则路程 15 秒会被算进等待，
            // 刚落地就被判成「来了 20 秒还没袋」，白冷却一次。
            let arrived = travelTo(dec.room.name);
            noteTravelOutcome(arrived, dec.room.name);
            if (arrived) { lastArriveAt = Date.now(); overlayMiss = 0; }
            if (arrived && dec.why === "登记时间") dec.room.timeGapTriedAt = Date.now();
            if (!arrived) {
                log("前往失败: " + shortName(dec.room.name) + "，30 秒内不再派往这间");
                if (dec.why === "赶开奖" && room) room.rushFailUntil = Date.now() + 12000;
                if (dec.why === "登记时间") {
                    dec.room.visitPurpose = "";
                    markTimeGapFail(dec.room, "前往失败，没到位");
                }
                // 【v8】普通前往失败也要冷却：v7 只给「赶开奖」挂了 12 秒冷却，
                //   于是 chooseNext 下一轮又挑同一间，形成「滑过去→没到→回原房→又滑过去」
                //   的死循环（用户看到的 1↔2 号房 5 秒来回，这是一条主要路径）。
                if (dec.room) dec.room.navFailUntil = Date.now() + 30000;
            }
            continue;
        }

        if (dec.action === "RESCAN") {
            log("补抓新福袋 " + shortName(dec.room.name));
            let okRescan = travelTo(dec.room.name);
            noteTravelOutcome(okRescan, dec.room.name);
            if (!okRescan) log("补抓前往失败");
            continue;
        }

        if (dec.action === "STAY") {
            let rem = dec.rem;
            // 时间够就先去“补看”：优先没读过的，其次最久没看的（含被判成“没有福袋”的）
            // 门槛 200 秒：来回一趟按 12.5 秒落地算要 30 秒上下，留足余量才不会误了本房开奖
            // 【v3】关掉「报名后离开」时不再出去补看：抖音写着“离开直播间会失去抽奖资格”，
            // 这时补看也是离开，宁可原地等。
            // 【v11】手动值守期间同理：人刚用按钮切过来，STAY 分支不能转头又把人搬走。
            let u = null;
            if (rem > Math.max(cfgNum("rushDrawSec", 75, 20, 120) + 20, 95) && Date.now() >= manualHoldUntil && Date.now() >= patrolHoldUntil &&
                storage.get("rescanUnknown", true) && (!dec.room.isJoined || storage.get("leaveAfterJoin", false))) {
                u = pickRescanRoom(dec.room);
                if (!u) u = pickStalestRoom(dec.room, rem);
                if (u && rem - travelCostSec(u) * 2 < 40) u = null;
                if (u) {
                    // 【v7】这趟也是「去把时间读回来」：给足 18 秒，别按 3.5 秒敷衍
                    if (!(u.endAt > Date.now() + 8000)) {
                        u.visitPurpose = "timegap";
                        u.timeGapTriedAt = Date.now();
                    }
                    log("最近目标是 " + shortName(dec.room.name) + "(" + fmtSec(rem) + ")，先去补看 " + shortName(u.name) + " 的福袋");
                    // 专门跑一趟，就把等待时间给足（不要按“刚看过”的 3.5 秒敷衍）
                    if (u.bagState === "NONE") u.bagState = "UNKNOWN";
                    // 【v10】到了才开始算「到访 18 秒」：路程那几秒不算，
                    //   否则 chooseNext 的 ①d 会用「已经过了 12 秒」把窗口提前结束。
                    let okStayGo = travelTo(u.name);
                    noteTravelOutcome(okStayGo, u.name);
                    if (okStayGo) { u.timeGapTriedAt = Date.now(); continue; }
                    u.visitPurpose = "";   // 没到就别留着「到访计时」，否则下次真到了会误判超时
                }
            }

            // 【v20】原来这里的「下滑探一间」搬到主循环的决策点（patrolStep），
            //   原因：它要求 rem > 200，而刚开奖的房 rem=0 / 只剩几十秒的房也轮不到，
            //   于是「设 5 间只登记 2 间」永远补不上。现在按「有没有别的事」判断，不看 rem。
            humanLike();
            updateFloaty("等窗口 " + shortName(dec.room.name) + " " + fmtSec(rem));
            // 【v13】这一觉可被手动指令打断：STAY 一睡 1.2~2 秒，
            //   按了按钮却要等它睡完才动，人会觉得按钮没反应。
            pauseSleepManual(random(1200, 2000));
            continue;
        }

        // 7) IDLE：当前没有任何已知目标
        if (allTargetKeywordsMatched() || activeTargetCount() >= maxTargetCount() ||
            (patrolTailAt && Date.now() - patrolTailAt < 600000) || stopCnt >= 4) {
            let u = pickRescanRoom(room);
            if (u && storage.get("rescanUnknown", true)) {
                singleEmptySince = 0;
                if (!(u.endAt > Date.now() + 8000)) {
                    u.visitPurpose = "timegap";
                    u.timeGapTriedAt = Date.now();
                }
                log("没有已知目标，补抓 " + shortName(u.name));
                let okIdleGo = travelTo(u.name);
                noteTravelOutcome(okIdleGo, u.name);
                if (okIdleGo) { u.timeGapTriedAt = Date.now(); continue; }
                u.visitPurpose = "";
            }
            // 【1分钟版】单房防不刷新死等：只剩 1 间活跃目标且持续无袋达到 singleIdleRefreshSec → 主动强刷一次
            if (activeTargetCount() <= 1 && isActiveTarget(room) && !(room.endAt > Date.now()) &&
                !manualPending() && Date.now() >= manualHoldUntil && Date.now() >= patrolHoldUntil) {
                if (!singleEmptySince) singleEmptySince = Date.now();
                let srSec = cfgNum("singleIdleRefreshSec", 90, 0, 300);
                if (srSec > 0) {
                    if (srSec < 45) srSec = 45;
                    let emptyElap = (Date.now() - singleEmptySince) / 1000;
                    if (emptyElap >= srSec) {
                        log("🔄 [" + room.name + "] 单房已连续 " + Math.round(emptyElap) +
                            " 秒未见福袋（防不刷新 bug）→ 主动强刷一次");
                        singleEmptySince = Date.now();
                        room.refreshCnt = 0;
                        let sRes = slideAwayAndBack(room);
                        if (sRes === "OK") {
                            lastNavAt = Date.now();
                            continue;
                        }
                    }
                }
            } else {
                singleEmptySince = 0;
            }
            humanLike();
            updateFloaty("等待新福袋");
            pauseSleepManual(random(1500, 2500));
            continue;
        }
        // 到边界先掉头，别滑出你设定的房间范围
        // 【v9】改用 order 的真实长度判断「谁是最后一间」：设置 4 间、实际只剩 2 间时，
        //   旧写法（curPos >= maxN-1 = 3）在 2 号房不会掉头，会一直往下滑，
        //   滑不动再反向，白白多试 2 轮。真实边界 = order.length - 1。
        let tailPos = order.length - 1;
        if (dir > 0 && tailPos >= 0 && curPos >= tailPos) dir = -1;
        else if (dir < 0 && curPos <= 0) dir = 1;

        let before = here;
        let after = slideOne(dir);
        if (!after || sameShop(after, before)) {
            // 【v9】往下滑不动 = 物理确认「后面没有关注房了」，记在房间上：
            //   以后开奖后强刷直接用上滑，不用再试一次下滑。
            let rb = findRoomByName(before);
            if (dir > 0 && rb && !rb.tailAt) {
                rb.tailAt = Date.now();
                log("[" + before + "] 确认是关注流最后一间（下滑翻不动页）");
            }
            stopCnt++;
            if (stopCnt >= 2) {
                dir = -dir;
                stopCnt = 0;
                log("已到边界，反向巡查");
            }
        } else {
            // 【v9】滑到了新房 → 原来的「最后一间」结论作废（后面又有房了）
            let rb2 = findRoomByName(before);
            if (rb2) rb2.tailAt = 0;
            stopCnt = 0;
            syncOrder(after, dir);
            getOrCreateRoom(after, curPos);
        }
        // 【v13】滑完这一格的小歇也可打断：手势已经收尾，提前返回没有副作用
        pauseSleepManual(250);
    }

    log("=== 巡查结束" + (stopReason ? "：" + stopReason : "") + " ===");
    updateFloaty(stopReason ? "已停止·房间全关" : "已停止");
    // 【v9】收尾统一在这里回桌面：在阻塞函数里切 App 会对着桌面读屏
    if (pendingHome) {
        pauseSleep(700);
        try { home(); } catch (e) { }
        log("已退回桌面");
    }
}

// ==================== 15. 启动与收尾 ====================

function cleanupAll() {
    isRunning = false;
    isPaused = false;
    stopFloatyTicker();
    try { if (floatWindow) { floatWindow.close(); } } catch (e) { }
    floatWindow = null;
    dropFrame();
    try { device.cancelKeepingAwake(); } catch (e) { }
}

function stopAll() {
    try {
        if (workThread && workThread.isAlive()) workThread.interrupt();
    } catch (e) { }
    workThread = null;
    cleanupAll();
    log("脚本已停止");
}

// ---------- 无障碍状态检测（auto.service 最可靠，拿不到时用一次轻量查询探针） ----------
function hasA11y() {
    try {
        if (typeof auto === "undefined") return false;
        if (auto.service) return true;
    } catch (e) { }
    try {
        // 没有无障碍时这里会抛异常，是最可靠的兜底探针
        textContains("__a11y_probe__").findOne(1);
        return true;
    } catch (e) {
        return false;
    }
}

/**
 * 【必须只在工作线程调用】
 * UI 线程上调用 auto.waitFor() 会把界面卡死，"去开启无障碍"的引导弹不出来，
 * 它就会超时返回 false —— 这正是"提示未开启无障碍"的根因（v17 放在 threads.start 里所以正常）。
 */
function ensureAccessibility() {
    if (hasA11y()) {
        log("无障碍服务已开启");
        return true;
    }
    log("无障碍未开启，调用 auto.waitFor() 引导开启…");
    try { auto.waitFor(); } catch (e) { log("auto.waitFor 异常: " + e); }
    for (let i = 0; i < 40; i++) {
        if (hasA11y()) {
            log("无障碍服务已就绪");
            return true;
        }
        sleep(500);
    }
    return hasA11y();
}

function saveUIConfigs() {
    storage.put("patrolMaxN", Math.max(1, Math.min(TARGET_MAX_LIMIT, parseInt(ui.patrolMaxN.text(), 10) || 2)));
    storage.put("targetRoomsText", String(ui.targetRoomsText.text() || "").trim());
    // 进房等福袋：滑进新房间后画面要重渲染，实测 12~15 秒才出袋，所以下限 14、默认 16
    storage.put("enterWaitSec", Math.max(14, Math.min(30, parseInt(ui.enterWaitSec.text(), 10) || 16)));
    storage.put("enterSettleMs", Math.max(0, Math.min(3000, parseInt(ui.enterSettleMs.text(), 10) || 0)));
    storage.put("timeGapWaitSec", Math.max(12, Math.min(40, parseInt(ui.timeGapWaitSec.text(), 10) || 18)));
    storage.put("timeGapRetrySec", Math.max(20, Math.min(300, parseInt(ui.timeGapRetrySec.text(), 10) || 50)));
    storage.put("newBagWaitSec", Math.max(5, Math.min(60, parseInt(ui.newBagWaitSec.text(), 10) || 16)));
    let srRaw = parseInt(ui.singleIdleRefreshSec.text(), 10);
    if (isNaN(srRaw)) srRaw = 90;
    storage.put("singleIdleRefreshSec", srRaw <= 0 ? 0 : Math.max(45, Math.min(300, srRaw)));
    storage.put("maxIdleMin", Math.max(5, Math.min(180, parseInt(ui.maxIdleMin.text(), 10) || 40)));
    storage.put("timeBugCoolSec", Math.max(60, Math.min(600, parseInt(ui.timeBugCoolSec.text(), 10) || 120)));

    let a = parseInt(ui.joinMinSec.text(), 10) || 25;
    let b = parseInt(ui.joinMaxSec.text(), 10) || 50;
    if (a > b) { let t = a; a = b; b = t; }
    storage.put("joinMinSec", Math.max(10, Math.min(120, a)));
    storage.put("joinMaxSec", Math.max(12, Math.min(120, b)));

    // 报名策略
    storage.put("immediateJoin", ui.immediateJoinToggle.isChecked());
    storage.put("leaveAfterJoin", ui.leaveAfterJoinToggle.isChecked());
    storage.put("rushDrawSec", Math.max(20, Math.min(120, parseInt(ui.rushDrawSec.text(), 10) || 75)));
    storage.put("stayGuardSec", Math.max(30, Math.min(900, parseInt(ui.stayGuardSec.text(), 10) || 70)));
    // 【v39】单次验证：取消验证间隔，仅保留最低剩余秒数门槛
    storage.put("verifyMinRemainSec", Math.max(10, Math.min(120, parseInt(ui.verifyMinRemainSec.text(), 10) || 30)));
    storage.put("joinConfirmMs", Math.max(180, Math.min(1200, parseInt(ui.joinConfirmMs.text(), 10) || 380)));

    // 【v13/1分钟-2】手动按钮：值守窗口 + 「验」的等袋上限（verifyHoldSec 支持填 0）
    storage.put("manualHoldSec", Math.max(10, Math.min(120, parseInt(ui.manualHoldSec.text(), 10) || 30)));
    let vhSave = parseInt(ui.verifyHoldSec.text(), 10);
    if (isNaN(vhSave)) vhSave = 0;
    storage.put("verifyHoldSec", Math.max(0, Math.min(30, vhSave)));
    storage.put("verifyBagWaitMs", Math.max(800, Math.min(4000, parseInt(ui.verifyBagWaitMs.text(), 10) || 1500)));

    // 【v19】防误点与自救（「七、防误点与自救」）
    storage.put("strictClickGuard", ui.strictClickGuardToggle.isChecked());
    storage.put("lostRecoverSec", Math.max(8, Math.min(60, parseInt(ui.lostRecoverSec.text(), 10) || 18)));

    // 设备适配
    storage.put("swipePct", Math.max(8, Math.min(SWIPE_PCT_MAX, parseInt(ui.swipePct.text(), 10) || 18)));
    storage.put("swipeMs", Math.max(60, Math.min(900, parseInt(ui.swipeMs.text(), 10) || 150)));
    // 【v9】只剩最后一间时冲出关注流用的距离（实测 18% 冲不动、30% 可以）
    storage.put("edgeSwipePct", Math.max(20, Math.min(45, parseInt(ui.edgeSwipePct.text(), 10) || 30)));
    storage.put("fastTravel", ui.fastTravelToggle.isChecked());
    // 【v23】单次转场上限（秒）：超了就认输，交给调度换目标
    storage.put("travelBudgetSec", Math.max(8, Math.min(60, parseInt(ui.travelBudgetSec.text(), 10) || 20)));
    storage.put("endedReenterSec", Math.max(6, Math.min(30, parseInt(ui.endedReenterSec.text(), 10) || 14)));
    let lm = parseInt(ui.likeMin.text(), 10) || 10;
    let lx = parseInt(ui.likeMax.text(), 10) || 30;
    if (lm > lx) { let t = lm; lm = lx; lx = t; }
    storage.put("likeMin", Math.max(2, Math.min(60, lm)));
    storage.put("likeMax", Math.max(6, Math.min(80, lx)));
    storage.put("likePerHour", Math.max(5, Math.min(200, parseInt(ui.likePerHour.text(), 10) || 45)));

    storage.put("rescanUnknown", ui.rescanToggle.isChecked());
    storage.put("autoDiscover", ui.autoDiscoverToggle.isChecked());
    // 【v21】开局分两趟（默认开）：先只读房名，再逐间读时间
    storage.put("twoPassScan", ui.twoPassScanToggle.isChecked());
    storage.put("onlyTargetPrize", ui.onlyTargetToggle.isChecked());
    storage.put("prizeWhiteWords", ui.prizeWhiteWords.text().trim());
    storage.put("prizeBlackWords", ui.prizeBlackWords.text().trim());
    storage.put("unknownAsTarget", ui.unknownAsTargetToggle.isChecked());
    storage.put("weakRodAsTarget", ui.weakRodToggle.isChecked());
    storage.put("fanClubMode", ui.fcAuto.isChecked() ? "auto" : "off");
    storage.put("randomLike", ui.randomLikeToggle.isChecked());
    storage.put("autoHome", ui.autoHomeToggle.isChecked());
    storage.put("noRoomHome", ui.noRoomHomeToggle.isChecked());
    storage.put("colorIconDetect", true);
}

ui.resetStatBtn.on("click", function () {
    storage.put("joinCount", 0);
    storage.put("winCount", 0);
    refreshStatUI();
    log("统计已清零");
    toast("统计已清零");
});

ui.openLogBtn.on("click", function () {
    if (logPath) {
        toast("日志: " + logPath);
        try { app.viewFile(logPath); } catch (e) { toast("日志路径: " + logPath); }
    } else {
        toast("本次尚未生成日志文件");
    }
});

ui.stopBtn.on("click", function () {
    stopAll();
    toast("已停止");
});

ui.startBtn.on("click", function () {
    saveUIConfigs();

    if (isRunning) { toast("脚本正在运行中"); return; }

    W = device.width;
    H = device.height;
    if (!W || !H) { toast("获取屏幕尺寸失败"); return; }

    initLogFile();
    let matched = (W === 1080 && H === 1920);
    log("屏幕: " + W + " x " + H + (matched ? "（雷电 1080x1920，坐标已标定）" :
        "（非 1080x1920，坐标按比例换算，识别若偏移请改 C 常量）"));
    try {
        ui.screenInfoText.setText("屏幕：" + W + " x " + H + (matched ? " ✔ 已标定" : " ⚠ 未标定，可能偏移"));
    } catch (e) { }
    if (!matched) toast("当前 " + W + "x" + H + "，不是标定的 1080x1920，识别可能偏移");

    isPaused = false;
    isRunning = true;
    // 【v29 修复】每次启动彻底重置上一局所有残留状态（v28 漏清 stopReason/endedStreak/BAD_ICON_XS）
    stopReason = "";
    pendingHome = false;
    closedBadges = [];
    recentClosedNames = [];
    endedStreak = 0;
    endedStreakAt = 0;
    lastEndedEscapeAt = 0;
    overlayMiss = 0;
    popupCloseFailStreak = 0;
    lastBagNodeScanAt = 0;
    lastOverlayBackAt = 0;
    lastArriveAt = 0;
    lastBackNavAt = 0;
    lastLiveUiHitAt = 0;
    lastFeedCheckAt = 0;
    lastFeedHit = false;
    lastListChkAt = 0;
    floatyOnList = false;
    BAD_ICON_XS = [];
    _lastOpenedPopup = null;
    // 【v11】清掉上一次运行留下的手动指令/值守窗口
    manualReq = "";
    manualReqAt = 0;
    manualBusy = false;
    manualHoldUntil = 0;
    rooms = [];
    order = [];
    curPos = -1;
    curName = "";
    expectedCurRoom = "";
    dir = 1;
    // 【v21】巡查进度记忆每局清零：新的一局从哪里开始扫，由这一局的 nameSweep 决定
    sweepDeepest = "";
    sweepDeepestPos = -1;
    patrolTailAt = 0;
    patrolHoldUntil = 0;
    patrolRetryAt = 0;
    lastPatrolAt = 0;
    patrolInitial = true;
    lastNavAt = 0;
    needOrderResync = "";
    resyncFromTop = false;
    lastResyncAt = 0;
    resyncSuppressUntil = 0;
    navStallStreak = 0;
    leftDouyinAt = 0;
    lastFgRoom = "";
    pendingFgReturnRoom = "";
    wasOnLiveList = false;
    _listTickerHits = 0;
    lastResyncLogAt = 0;
    lastLikeAt = 0;
    likeSkipUntil = 0;
    likeBursts = [];
    likeAnchor = null;
    singleEmptySince = 0;
    lastFoundBagGlobalAt = Date.now();

    initFloaty();
    startFloatyTicker();
    refreshStatUI();
    toast("已启动，正在申请无障碍 / 截屏权限…");

    workThread = threads.start(function () {
        try {
            // 【关键】无障碍要和 v17 一样在工作线程里等，且不能只信 auto.waitFor() 的返回值
            if (!ensureAccessibility()) {
                log("无障碍服务未开启，脚本无法运行");
                toast("请先开启 AutoJs6 的无障碍服务");
                return;
            }
            if (!requestScreenCapture()) {
                log("截屏权限被拒绝");
                toast("截屏权限被拒绝");
                return;
            }
            device.keepScreenDim();
            if (!initOcr()) {
                log("OCR 引擎不可用，无法识别画面，请检查 AutoJs6 的 OCR 插件是否安装");
                toast("OCR 引擎不可用，已停止");
                return;
            }
            log("权限就绪，等待抖音到前台…");
            let waited = 0;
            while (!isDouyinForeground() && waited < 60000) {
                if (waited === 0) {
                    log("当前不在抖音，等你自己切过去（最多等 60 秒）");
                    toast("请切到抖音直播间");
                }
                sleep(500);
                waited += 500;
            }
            if (!isDouyinForeground()) log("等不到抖音前台，按当前画面开始（可能读不到店名）");
            log("开始巡查");
            toast("Leidian v43-1分钟-12-2 开始运行");
            mainLoop();
        } catch (err) {
            log("运行异常: " + err);
            try { log("堆栈: " + (err.stack || "")); } catch (e) { }
        } finally {
            isRunning = false;
            stopFloatyTicker();
            try { if (floatWindow) floatWindow.close(); } catch (e) { }
            floatWindow = null;
            dropFrame();
            try { device.cancelKeepingAwake(); } catch (e) { }
        }
    });
});

events.on("exit", function () {
    stopFloatyTicker();
    try { if (workThread && workThread.isAlive()) workThread.interrupt(); } catch (e) { }
    try { if (floatWindow) floatWindow.close(); } catch (e) { }
    dropFrame();
    try { device.cancelKeepingAwake(); } catch (e) { }
});

refreshStatUI();
