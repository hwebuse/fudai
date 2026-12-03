"ui";

/**
 * ============================================================================
 * 抖音福袋 · 下滑力度试验台（设置页 + 悬浮窗控制）
 * ============================================================================
 *
 * 用法（就三步）：
 *   1. 在本页拖动滑块，设定「下滑距离 / 时长 / 间隔」；
 *   2. 点「显示浮窗」——屏幕边上出现一个小浮窗，上面有【开始】【停止】；
 *   3. 切到抖音（站在一个从关注列表进去的直播间里），点浮窗上的【开始】，
 *      它就会按你设的距离一次次往下滑。看效果，觉得不对就回来改距离。
 *
 * 浮窗上的按钮：
 *   开始    按设定值循环下滑（间隔可调），再点一次不会叠加
 *   停止    立刻停下（正在滑的那一次会滑完）
 *   单滑    只滑一次，方便一步一步看
 *   距 −/+  不打开本页也能微调下滑距离（每次 ±2.5%），立即生效
 *   关闭    停下滑动并收起浮窗
 *
 * 判断标准（看房间标题变化）：
 *   位移 ≈55~60% + 时长 350~430ms → 一般在关注列表里一间一间走；
 *   位移 ≥75% 或 时长 ≤200ms（甩） → 容易连翻，到了列表末尾就续推荐流（随机房）。
 *   注意：关注列表末尾自然会进推荐流，试的时候站在列表中间的房间上。
 *
 * 本页配置也会存到 storages("swipe_force_cfg")，主脚本可以直接读：
 *   var sfc = storages.create("swipe_force_cfg");
 *   swipe(x, H*sfc.get("y1",0.78), x, H*sfc.get("y2",0.215),
 *         random(sfc.get("durMin",320), sfc.get("durMax",430)));
 * ============================================================================
 */

// ==================== 1. 默认值 / 存储 ====================

var SF_STORE = storages.create("swipe_force_cfg");

var SF_DEF = {
    y1: 0.780,      // 起手高度（屏幕下方）
    y2: 0.215,      // 收手高度（屏幕上方）
    dur: 375,       // 滑动时长（ms）
    gap: 2500,      // 两次滑动之间的间隔（ms）
    x: 0.500,       // 起手横向位置
    jit: 32         // 横向抖动（px）
};

var SF_PRESETS = {
    safe: { label: "稳·关注流", y1: 0.780, y2: 0.215, dur: 375 },
    edge: { label: "灰区·试探", y1: 0.870, y2: 0.130, dur: 330 },
    jump: { label: "强·跳出", y1: 0.900, y2: 0.120, dur: 180 }
};

var SF_W = device.width;
var SF_H = device.height;

// 运行时参数（浮窗和线程都读它，保证跟滑块同步）
var SF_CFG = {
    y1: SF_DEF.y1,
    y2: SF_DEF.y2,
    dur: SF_DEF.dur,
    gap: SF_DEF.gap,
    x: SF_DEF.x,
    jit: SF_DEF.jit
};

// 运行状态
var SF_STATE = {
    running: false,
    stop: false,
    count: 0,
    thread: null
};

var SF_WIN = null;      // 浮窗

function sfPad2(n) { return (n < 10 ? "0" : "") + n; }
function sfClamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function sfPct(v) { return (Math.round(v * 1000) / 10) + "%"; }

// ==================== 2. 设置界面 ====================

ui.layout(
    <ScrollView bg="#F4F5F7">
        <vertical padding="14">
            <text text="下滑力度试验台" textSize="19sp" textColor="#1A1A1A" textStyle="bold" marginBottom="2"/>
            <text text="先设距离 → 点「显示浮窗」→ 切到抖音点浮窗上的「开始」观察效果" textSize="10.5sp" textColor="#666666" marginBottom="8"/>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="一、快选（套用后可继续微调）" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>
                    <horizontal>
                        <button id="presetSafe" text="稳·关注流" w="0dp" layout_weight="1" h="38dp" textSize="12sp"/>
                        <button id="presetEdge" text="灰区·试探" w="0dp" layout_weight="1" h="38dp" textSize="12sp" marginLeft="6"/>
                        <button id="presetJump" text="强·跳出" w="0dp" layout_weight="1" h="38dp" textSize="12sp" marginLeft="6"/>
                    </horizontal>
                    <text id="presetHint" text="当前：稳·关注流（只走一间）" textSize="10.5sp" textColor="#666666" marginTop="4"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="二、下滑距离" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>

                    <horizontal gravity="center_vertical">
                        <text text="起手高度（手指落点，靠屏幕底）" textSize="11.5sp" w="0dp" layout_weight="1"/>
                        <text id="valFrom" text="78%" textSize="12sp" textColor="#0066CC"/>
                    </horizontal>
                    <seekbar id="seekFrom" max="1000" progress="780" w="*" marginTop="1"/>
                    <text id="hintFrom" text="" textSize="10sp" textColor="#999999" marginBottom="6"/>

                    <horizontal gravity="center_vertical">
                        <text text="收手高度（手指抬起，靠屏幕上）" textSize="11.5sp" w="0dp" layout_weight="1"/>
                        <text id="valTo" text="21.5%" textSize="12sp" textColor="#0066CC"/>
                    </horizontal>
                    <seekbar id="seekTo" max="1000" progress="215" w="*" marginTop="1"/>
                    <text id="hintTo" text="" textSize="10sp" textColor="#999999" marginBottom="6"/>

                    <text id="distInfo" text="" textSize="13sp" textColor="#0066CC" textStyle="bold"/>
                    <text id="distWarn" text="" textSize="10.5sp" textColor="#CC0000" marginTop="2"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="三、时长与间隔" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>

                    <horizontal gravity="center_vertical">
                        <text text="滑动时长（越短越像甩）" textSize="11.5sp" w="0dp" layout_weight="1"/>
                        <text id="valDur" text="375ms" textSize="12sp" textColor="#0066CC"/>
                    </horizontal>
                    <seekbar id="seekDur" max="900" progress="375" w="*" marginTop="1"/>
                    <text text="200ms 以下算甩，400ms 以上算慢拖；保存时上下浮动 30ms" textSize="10sp" textColor="#999999" marginBottom="6"/>

                    <horizontal gravity="center_vertical">
                        <text text="两次滑动间隔" textSize="11.5sp" w="0dp" layout_weight="1"/>
                        <text id="valGap" text="2.5s" textSize="12sp" textColor="#0066CC"/>
                    </horizontal>
                    <seekbar id="seekGap" max="6000" progress="2500" w="*" marginTop="1"/>
                    <text text="点「开始」后按这个节奏一直滑，直到点「停止」" textSize="10sp" textColor="#999999"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="四、起手位置与抖动" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="4"/>

                    <horizontal gravity="center_vertical">
                        <text text="起手横向位置" textSize="11.5sp" w="0dp" layout_weight="1"/>
                        <text id="valX" text="50%" textSize="12sp" textColor="#0066CC"/>
                    </horizontal>
                    <seekbar id="seekX" max="90" progress="50" w="*" marginTop="1"/>

                    <horizontal gravity="center_vertical">
                        <text text="横向抖动（避免每次都同一条直线）" textSize="11.5sp" w="0dp" layout_weight="1"/>
                        <text id="valJit" text="32px" textSize="12sp" textColor="#0066CC"/>
                    </horizontal>
                    <seekbar id="seekJit" max="80" progress="32" w="*" marginTop="1"/>
                </vertical>
            </card>

            <card w="*" h="auto" margin="0 4" cardCornerRadius="8dp" cardElevation="2dp" contentPadding="10">
                <vertical>
                    <text text="五、这组力度的判定" textStyle="bold" textColor="#333333" textSize="13sp" marginBottom="3"/>
                    <text id="verdictText" text="" textSize="12sp" textColor="#333333"/>
                    <text text="参考线：位移 ≤65% 且 速度 ≤5500px/s → 一般只走一间；位移 ≥75% 或 速度 ≥8500px/s → 容易连翻/跳出。" textSize="10sp" textColor="#999999" marginTop="3"/>
                </vertical>
            </card>

            <horizontal marginTop="8">
                <button id="floatBtn" text="显示浮窗" style="Widget.AppCompat.Button.Colored" w="0dp" layout_weight="1" h="48dp" textSize="16sp"/>
                <button id="saveBtn" text="仅保存" w="96dp" h="48dp" textSize="13sp" marginLeft="8"/>
            </horizontal>
            <text text="浮窗出现后切到抖音；浮窗可拖动，贴近屏幕边缘不挡直播画面" textSize="10sp" textColor="#999999" marginTop="4" marginBottom="12"/>
        </vertical>
    </ScrollView>
);

// ==================== 3. 读值 / 回填 / 刷新 ====================

function sfReadUI() {
    // 高度用 0.1% 精度（max=1000），避免 0.215 被取整成 0.22
    var from = sfClamp(ui.seekFrom.getProgress(), 80, 960);
    var to = sfClamp(ui.seekTo.getProgress(), 40, 920);
    var dur = sfClamp(ui.seekDur.getProgress(), 100, 900);
    var gap = sfClamp(ui.seekGap.getProgress(), 800, 6000);
    var x = sfClamp(ui.seekX.getProgress(), 10, 90);
    var jit = sfClamp(ui.seekJit.getProgress(), 0, 80);

    return {
        y1: from / 1000,
        y2: to / 1000,
        dur: dur,
        gap: gap,
        x: x / 100,
        jit: jit
    };
}

function sfApply(cfg, hint) {
    ui.seekFrom.setProgress(Math.round(cfg.y1 * 1000));
    ui.seekTo.setProgress(Math.round(cfg.y2 * 1000));
    ui.seekDur.setProgress(Math.round(cfg.dur));
    ui.seekGap.setProgress(Math.round(cfg.gap));
    ui.seekX.setProgress(Math.round(cfg.x * 100));
    ui.seekJit.setProgress(Math.round(cfg.jit));
    if (hint) ui.presetHint.setText(hint);
    sfRefresh();
}

function sfRefresh() {
    var c = sfReadUI();

    // 同步给运行时（浮窗/线程用）
    SF_CFG.y1 = c.y1;
    SF_CFG.y2 = c.y2;
    SF_CFG.dur = c.dur;
    SF_CFG.gap = c.gap;
    SF_CFG.x = c.x;
    SF_CFG.jit = c.jit;

    var distRatio = Math.abs(c.y1 - c.y2);
    var distPx = Math.round(SF_H * distRatio);
    var speed = Math.round(distPx / c.dur * 1000);

    ui.valFrom.setText(sfPct(c.y1));
    ui.valTo.setText(sfPct(c.y2));
    ui.valDur.setText(c.dur + "ms");
    ui.valGap.setText((c.gap / 1000).toFixed(1) + "s");
    ui.valX.setText(sfPct(c.x) + "（" + Math.round(SF_W * c.x) + "px）");
    ui.valJit.setText(c.jit + "px");

    ui.hintFrom.setText("屏幕底部往上 " + sfPct(1 - c.y1) + " 处（约 " + Math.round(SF_H * c.y1) + "px）");
    ui.hintTo.setText("约 " + Math.round(SF_H * c.y2) + "px 处");

    ui.distInfo.setText("位移 " + sfPct(distRatio) + " ≈ " + distPx + "px　（屏高 " + SF_H + "）");

    if (c.y2 >= c.y1) {
        ui.distWarn.setText("⚠ 收手高度必须高于起手高度，否则滑不动（开始时会自动对调）");
    } else if (distRatio < 0.30) {
        ui.distWarn.setText("⚠ 位移偏小，可能推不过当前页、被回弹");
    } else if (c.y1 > 0.94 || c.y2 < 0.06) {
        ui.distWarn.setText("⚠ 太贴近屏幕边缘，部分机型会被系统手势区截断");
    } else {
        ui.distWarn.setText("");
    }

    var level, verdict;
    if (distRatio <= 0.65 && speed <= 5500) {
        level = "稳";
        verdict = "预计只在关注流内翻一间";
    } else if (distRatio >= 0.75 || speed >= 8500) {
        level = "强";
        verdict = "容易连翻多间，末尾会续推荐流（随机房）";
    } else {
        level = "灰";
        verdict = "偶发连翻两间，多试几次再定";
    }
    ui.verdictText.setText("档位：" + level + "　位移 " + sfPct(distRatio) + " / 速度 " + speed + "px/s\n" + verdict);

    sfUpdatePanel();
}

var SF_SEEK_LISTENER = {
    onProgressChanged: function (sb, progress, fromUser) { sfRefresh(); },
    onStartTrackingTouch: function () { },
    onStopTrackingTouch: function () { }
};

ui.seekFrom.setOnSeekBarChangeListener(SF_SEEK_LISTENER);
ui.seekTo.setOnSeekBarChangeListener(SF_SEEK_LISTENER);
ui.seekDur.setOnSeekBarChangeListener(SF_SEEK_LISTENER);
ui.seekGap.setOnSeekBarChangeListener(SF_SEEK_LISTENER);
ui.seekX.setOnSeekBarChangeListener(SF_SEEK_LISTENER);
ui.seekJit.setOnSeekBarChangeListener(SF_SEEK_LISTENER);

// ==================== 4. 保存 ====================

function sfSave() {
    var c = sfReadUI();
    if (c.y2 >= c.y1) {
        toast("收手高度必须高于起手高度");
        return false;
    }

    SF_STORE.put("y1", c.y1);
    SF_STORE.put("y2", c.y2);
    SF_STORE.put("durMin", Math.max(60, c.dur - 30));
    SF_STORE.put("durMax", c.dur + 30);
    SF_STORE.put("gapMs", c.gap);
    SF_STORE.put("x", c.x);
    SF_STORE.put("xJitterPx", c.jit);
    return true;
}

// ==================== 5. 浮窗 ====================

function sfFloatyPanel() {
    return (
        <frame w="176" h="auto" bg="#F2FFFFFF">
            <vertical padding="8">
                <text id="dragArea" text="下滑力度 · 按住拖动" textSize="10.5sp" textColor="#1A1A1A" textStyle="bold"/>
                <text id="infoText" text="--" textSize="10sp" textColor="#0066CC" marginTop="2"/>
                <text id="countText" text="已滑 0 次" textSize="10sp" textColor="#666666" marginTop="1"/>

                <horizontal marginTop="5">
                    <button id="btnStart" text="开始" w="0dp" layout_weight="1" h="34dp" textSize="12sp"/>
                    <button id="btnStop" text="停止" w="0dp" layout_weight="1" h="34dp" textSize="12sp" marginLeft="4"/>
                    <button id="btnSingle" text="单滑" w="0dp" layout_weight="1" h="34dp" textSize="12sp" marginLeft="4"/>
                </horizontal>
                <horizontal marginTop="3">
                    <button id="btnMinus" text="距 −" w="0dp" layout_weight="1" h="30dp" textSize="11sp"/>
                    <button id="btnPlus" text="距 +" w="0dp" layout_weight="1" h="30dp" textSize="11sp" marginLeft="4"/>
                    <button id="btnClose" text="关闭" w="0dp" layout_weight="1" h="30dp" textSize="11sp" marginLeft="4"/>
                </horizontal>
            </vertical>
        </frame>
    );
}

function sfEnsureFloaty() {
    if (SF_WIN) return true;

    try {
        if (!floaty.checkPermission()) {
            toast("请先允许「悬浮窗」权限，再点一次显示浮窗");
            floaty.requestPermission();
            return false;
        }
    } catch (e) {
        // 老版本 Auto.js 没有 checkPermission，直接往下建，建失败再提示
    }

    try {
        SF_WIN = floaty.rawWindow(sfFloatyPanel());

        var density = 1;
        try { density = context.getResources().getDisplayMetrics().density; } catch (e) { }
        var panelW = Math.round(176 * density);
        try {
            SF_WIN.setPosition(Math.max(0, SF_W - panelW - 8), Math.round(SF_H * 0.32));
        } catch (e) { }

        // 拖动
        var wx = 0, wy = 0, downX = 0, downY = 0;
        SF_WIN.dragArea.setOnTouchListener(function (view, event) {
            switch (event.getAction()) {
                case event.ACTION_DOWN:
                    wx = SF_WIN.getX();
                    wy = SF_WIN.getY();
                    downX = event.getRawX();
                    downY = event.getRawY();
                    return true;
                case event.ACTION_MOVE:
                    SF_WIN.setPosition(wx + (event.getRawX() - downX), wy + (event.getRawY() - downY));
                    return true;
            }
            return true;
        });

        SF_WIN.btnStart.click(function () { sfStart(); });
        SF_WIN.btnStop.click(function () { sfStop(); });
        SF_WIN.btnSingle.click(function () { sfSingle(); });
        SF_WIN.btnMinus.click(function () { sfNudge(-0.025); });
        SF_WIN.btnPlus.click(function () { sfNudge(0.025); });
        SF_WIN.btnClose.click(function () { sfClosePanel(); });

        sfUpdatePanel();
        return true;
    } catch (e) {
        SF_WIN = null;
        toast("浮窗创建失败：" + e);
        return false;
    }
}

function sfUpdatePanel(title) {
    if (!SF_WIN) return;
    try {
        var dist = Math.abs(SF_CFG.y1 - SF_CFG.y2);
        SF_WIN.infoText.setText(
            "位移 " + sfPct(dist) + " / " + Math.round(SF_H * dist) + "px\n" +
            "时长 " + SF_CFG.dur + "ms　间隔 " + (SF_CFG.gap / 1000).toFixed(1) + "s");
        SF_WIN.countText.setText(title ? (title + "｜已滑 " + SF_STATE.count + " 次")
            : ("已滑 " + SF_STATE.count + " 次" + (SF_STATE.running ? "（运行中）" : "")));
    } catch (e) { }
}

function sfClosePanel() {
    sfStop();
    try { floaty.closeAll(); } catch (e) { }
    SF_WIN = null;
    toast("浮窗已收起");
}

// ==================== 6. 滑动执行 ====================

function sfInSelfApp() {
    try {
        var pkg = currentPackage();
        var self = context.getPackageName();
        return pkg && self && pkg === self;
    } catch (e) {
        return false;
    }
}

// 可被「停止」打断的等待
function sfWait(ms) {
    var end = Date.now() + ms;
    while (Date.now() < end) {
        if (SF_STATE.stop) return false;
        sleep(Math.min(120, Math.max(1, end - Date.now())));
    }
    return !SF_STATE.stop;
}

function sfSwipeOnce() {
    var dist = Math.abs(SF_CFG.y1 - SF_CFG.y2);
    if (dist < 0.03) return false;

    var yTop = Math.min(SF_CFG.y1, SF_CFG.y2);
    var yBottom = Math.max(SF_CFG.y1, SF_CFG.y2);
    var y1 = Math.floor(SF_H * yBottom);   // 下滑：从下往上拖
    var y2 = Math.floor(SF_H * yTop);

    var jit = Math.max(0, Math.round(SF_CFG.jit));
    var x = Math.floor(SF_W * SF_CFG.x) + (jit > 0 ? random(-jit, jit) : 0);
    x = sfClamp(x, 8, SF_W - 8);

    var dur = sfClamp(Math.round(SF_CFG.dur) + random(-30, 30), 60, 1200);

    try { if (SF_WIN) SF_WIN.setTouchable(false); } catch (e) { }
    var ok = true;
    try {
        swipe(x, y1, x, y2, dur);
    } catch (e) {
        ok = false;
    }
    try { if (SF_WIN) SF_WIN.setTouchable(true); } catch (e) { }

    if (ok) {
        SF_STATE.count++;
        sfUpdatePanel();
    }
    return ok;
}

function sfSingle() {
    if (SF_STATE.running) {
        toast("正在循环中，先点停止");
        return;
    }
    if (!SF_WIN) return;
    if (sfInSelfApp()) {
        toast("请先切到抖音，再点单滑");
        return;
    }
    threads.start(function () {
        try { auto.waitFor(); } catch (e) { }
        sleep(600);
        if (!sfSwipeOnce()) toast("滑动失败：检查无障碍权限或距离是否太小");
    });
}

function sfStart() {
    if (SF_STATE.running) {
        toast("已经在滑了");
        return;
    }
    if (!SF_WIN) return;

    if (sfInSelfApp()) {
        toast("先切到抖音，再点浮窗上的「开始」");
        return;
    }

    SF_STATE.stop = false;
    SF_STATE.running = true;
    SF_STATE.count = 0;
    sfUpdatePanel("运行中");

    SF_STATE.thread = threads.start(function () {
        try { auto.waitFor(); } catch (e) { }

        var first = true;
        var failCount = 0;
        while (!SF_STATE.stop) {
            if (first) {
                // 给手指离开屏幕的时间
                if (!sfWait(800)) break;
                first = false;
            }

            if (sfSwipeOnce()) {
                failCount = 0;
            } else {
                failCount++;
                if (failCount >= 3) {
                    toast("连续滑动失败：检查无障碍权限，或距离是否太小");
                    break;
                }
                if (!sfWait(600)) break;
                continue;
            }

            if (!sfWait(SF_CFG.gap)) break;
        }

        SF_STATE.running = false;
        sfUpdatePanel("已停止");
    });
}

function sfStop() {
    SF_STATE.stop = true;
    SF_STATE.running = false;
    sfUpdatePanel("已停止");
}

// 浮窗上微调距离：只改收手高度，起手高度不动
function sfNudge(delta) {
    var dist = sfClamp(Math.abs(SF_CFG.y1 - SF_CFG.y2) + delta, 0.15, 0.85);
    var y2 = sfClamp(SF_CFG.y1 - dist, 0.03, 0.97);
    SF_CFG.y2 = Math.round(y2 * 1000) / 1000;

    // 设置页上的滑块跟着动（如果在后台也无害）
    try { ui.seekTo.setProgress(Math.round(SF_CFG.y2 * 1000)); } catch (e) { }

    SF_STORE.put("y2", SF_CFG.y2);
    sfUpdatePanel();
    toast("位移 " + sfPct(Math.abs(SF_CFG.y1 - SF_CFG.y2)));
}

// ==================== 7. 事件 ====================

ui.presetSafe.click(function () {
    var p = SF_PRESETS.safe;
    sfApply({ y1: p.y1, y2: p.y2, dur: p.dur, gap: SF_CFG.gap, x: SF_CFG.x, jit: SF_CFG.jit },
        "当前：稳·关注流（只走一间）");
});
ui.presetEdge.click(function () {
    var p = SF_PRESETS.edge;
    sfApply({ y1: p.y1, y2: p.y2, dur: p.dur, gap: SF_CFG.gap, x: SF_CFG.x, jit: SF_CFG.jit },
        "当前：灰区·试探（可能连翻两间）");
});
ui.presetJump.click(function () {
    var p = SF_PRESETS.jump;
    sfApply({ y1: p.y1, y2: p.y2, dur: p.dur, gap: SF_CFG.gap, x: SF_CFG.x, jit: SF_CFG.jit },
        "当前：强·跳出（会滑进随机房）");
});

ui.saveBtn.click(function () {
    if (sfSave()) toast("已保存");
});

ui.floatBtn.click(function () {
    if (!sfSave()) return;
    if (!sfEnsureFloaty()) return;
    toast("浮窗已显示，切到抖音后点「开始」");
});

// ==================== 8. 启动回填 ====================

(function sfInit() {
    var y1 = Number(SF_STORE.get("y1", SF_DEF.y1));
    var y2 = Number(SF_STORE.get("y2", SF_DEF.y2));
    var durMin = Number(SF_STORE.get("durMin", SF_DEF.dur - 30));
    var durMax = Number(SF_STORE.get("durMax", SF_DEF.dur + 30));
    var gap = Number(SF_STORE.get("gapMs", SF_DEF.gap));
    var x = Number(SF_STORE.get("x", SF_DEF.x));
    var jit = Number(SF_STORE.get("xJitterPx", SF_DEF.jit));

    if (!(y1 > 0 && y1 < 1)) y1 = SF_DEF.y1;
    if (!(y2 > 0 && y2 < 1)) y2 = SF_DEF.y2;
    if (!(durMin > 0 && durMax > durMin)) { durMin = SF_DEF.dur - 30; durMax = SF_DEF.dur + 30; }
    if (!(gap >= 800 && gap <= 6000)) gap = SF_DEF.gap;

    sfApply({
        y1: y1,
        y2: y2,
        dur: (durMin + durMax) / 2,
        gap: gap,
        x: x,
        jit: jit
    }, "当前：已载入上次保存的配置");
})();
