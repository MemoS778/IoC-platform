"""Analist çalışma alanı için sunum stilleri."""

STYLES = """
<style>
.stApp { background: #101419; }
.block-container { max-width: 1440px; padding-top: 2.4rem; padding-bottom: 3rem; }
[data-testid="stSidebar"] { background: #141a21; border-right: 1px solid #29313b; }
h1, h2, h3 { letter-spacing: -.035em; }
h1 { font-size: 2rem !important; font-weight: 600 !important; }
h3 { font-size: 1.12rem !important; }
.eyebrow { color: #8797aa; font: 600 11px monospace; letter-spacing: .16em; margin-bottom: 12px; }
.brand { color: #edf1f7; font-size: 21px; font-weight: 650; letter-spacing: -.04em; }
.brand small { color: #8797aa; font: 11px monospace; margin-left: 8px; }
.subtitle { color: #95a2b3; font-size: 14px; margin-bottom: 24px; }
.source-row { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px solid #29313b; font-size: 12px; }
.source-row span { color: #94a3b8; }
.source-row strong { font-weight: 500; color: #c4cfdd; }
.section-label { color: #8797aa; font: 600 11px monospace; letter-spacing: .12em; margin: 18px 0 10px; }
[data-testid="stForm"] { background: #171d25; border: 1px solid #303a47; border-radius: 6px; padding: 22px; }
[data-testid="stMetric"] { background: #171d25; border: 1px solid #293440; border-radius: 5px; padding: 16px 20px; }
[data-testid="stMetricValue"] { font-family: monospace; font-size: 30px; }
[data-testid="stMetricLabel"] { color: #9cabbc; }
.stButton button, .stDownloadButton button { border-radius: 4px; font-weight: 500; }
.stTextInput input { font-family: monospace; }
.stTabs [data-baseweb="tab-list"] { gap: 24px; border-bottom: 1px solid #293440; }
.stTabs [data-baseweb="tab"] { font-size: 13px; }
.empty-state { padding: 44px 28px; border: 1px dashed #35404e; border-radius: 6px; margin-top: 22px; }
.empty-state h3 { color: #c5cfdb; margin: 0 0 8px; }
.empty-state p { color: #8797aa; font-size: 14px; max-width: 640px; margin: 0; }
.footnote { color: #76869a; font: 11px monospace; margin-top: 32px; border-top: 1px solid #293440; padding-top: 14px; }
@media (max-width: 640px) { .block-container { padding: 1.4rem 1rem; } }
</style>
"""
