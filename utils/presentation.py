"""Threat Intelligence Workbench: düz yüzeyler, kanıt odaklı renkler."""

STYLES = """
<style>
:root { --ioc-bg:#0B1220; --ioc-surface:#141E2B; --ioc-border:#2A394B; --ioc-text:#E6EDF5; --ioc-muted:#A7B5C6; --ioc-accent:#67D4E2; --ioc-risk:#FF8D96; --ioc-warn:#F2C66D; }
.stApp { background:var(--ioc-bg); color:var(--ioc-text); font-family:system-ui,sans-serif; }
.block-container { max-width:1440px; padding:2rem 2rem 3rem; }
[data-testid="stSidebar"] { background:var(--ioc-surface); border-right:1px solid var(--ioc-border); }
h1 { font-size:24px !important; font-weight:650 !important; }
h2,h3 { font-size:18px !important; }
code,pre,.technical { font-family:ui-monospace,Consolas,monospace; overflow-wrap:anywhere; }
.hero { margin:0 0 24px; }
.hero h1 { margin:4px 0 8px; }
.hero p { color:var(--ioc-muted); margin:0; max-width:850px; }
.eyebrow,.section-label { font-size:12px; color:var(--ioc-muted); letter-spacing:.05em; }
.brand-name { font-size:21px; font-weight:650; }
.brand-sub { color:var(--ioc-muted); font-size:12px; margin-top:4px; }
.brand { margin-bottom:24px; }
.section-label { margin:24px 0 8px; }
.sidebar-source { padding:8px 0; display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; border-bottom:1px solid var(--ioc-border); font-size:14px; }
.sidebar-source span { color:var(--ioc-muted); }
.evidence-summary { padding:16px; background:var(--ioc-surface); border:1px solid var(--ioc-border); border-radius:6px; margin:8px 0 12px; }
.evidence-summary strong { font-size:18px; }
.evidence-summary p { margin:8px 0; font-size:14px; }
.evidence-summary small { color:var(--ioc-muted); font-size:12px; }
.finding { color:var(--ioc-risk); }
.received { color:var(--ioc-accent); }
.attention { color:var(--ioc-warn); }
.neutral { color:var(--ioc-text); }
.status { font-size:14px; }
.source-comparison { margin:16px 0 24px; }
.source-comparison table { width:100%; border-collapse:collapse; table-layout:fixed; font-size:14px; }
.source-comparison caption { text-align:left; color:var(--ioc-text); font-weight:600; font-size:18px; padding:0 0 12px; caption-side:top; }
.source-comparison th,.source-comparison td { text-align:left; vertical-align:top; padding:12px; border-bottom:1px solid var(--ioc-border); overflow-wrap:anywhere; line-height:1.5; }
.source-comparison thead { background:var(--ioc-surface); }
.source-comparison thead th:nth-child(1) { width:16%; }
.source-comparison thead th:nth-child(2) { width:20%; }
.source-comparison thead th:nth-child(3) { width:31%; }
.source-comparison td:last-child { color:var(--ioc-muted); font-size:12px; }
.empty-state { padding:16px 0; border-top:1px solid var(--ioc-border); margin-top:16px; }
.empty-state p { color:var(--ioc-muted); }
[data-testid="stMetric"] { padding:8px 0; }
[data-testid="stMetricValue"] { font-size:24px; font-family:ui-monospace,Consolas,monospace; }
[data-testid="stForm"] { background:var(--ioc-surface); border-radius:6px; }
button:focus-visible,a:focus-visible,input:focus-visible,textarea:focus-visible,[role="combobox"]:focus-visible,summary:focus-visible { outline:2px solid var(--ioc-accent) !important; outline-offset:2px; }
button { min-height:40px; }
.footer { border-top:1px solid var(--ioc-border); color:var(--ioc-muted); font-size:12px; margin-top:32px; padding-top:12px; }
@media(max-width:1199px) { [data-testid="stHorizontalBlock"] { flex-wrap:wrap; } [data-testid="stColumn"] { min-width:min(100%,340px); } }
@media(max-width:1199px) { .st-key-analysis_details > div > [data-testid="stHorizontalBlock"] > [data-testid="stColumn"] { flex:1 1 100% !important; width:100% !important; } }
@media(max-width:767px) {
.block-container { padding:1rem 1rem 2rem; }
[data-testid="stColumn"] { width:100% !important; flex:1 1 100% !important; min-width:0 !important; }
.source-comparison table,.source-comparison tbody,.source-comparison tr,.source-comparison td,.source-comparison th { display:block; width:100%; }
.source-comparison thead { display:none; }
.source-comparison tr { margin-bottom:16px; padding:12px; background:var(--ioc-surface); border:1px solid var(--ioc-border); border-radius:6px; }
.source-comparison th,.source-comparison td { padding:6px 0; border:0; }
.source-comparison td::before { content:attr(data-label); display:block; color:var(--ioc-muted); font-size:12px; margin-bottom:4px; }
button { min-height:44px; }
input,textarea { font-size:16px !important; }
}
</style>
"""
