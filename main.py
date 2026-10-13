"""CTI IoC Platformu: yerel Streamlit giriş noktası."""

import json
from datetime import datetime

import streamlit as st

from modules.demo import SAMPLES, demo_report
from modules.internetdb import SourceError, lookup_ip
from utils.indicators import parse_indicator
from utils.presentation import STYLES

st.set_page_config(page_title="IoC Platform | Analist çalışma alanı", layout="wide")
st.markdown(STYLES, unsafe_allow_html=True)


@st.cache_data(ttl=3600, max_entries=128, show_spinner=False)
def cached_lookup(value: str) -> dict:
    return lookup_ip(value)


def render_report(report: dict) -> None:
    st.divider()
    heading, download = st.columns([3, 1], vertical_alignment="center")
    heading.subheader("Gösterge incelemesi")
    content = json.dumps(report, ensure_ascii=False, indent=2)
    download.download_button("JSON raporunu indir", content, file_name=f"ioc-{report['mode']}-report.json", mime="application/json", width="stretch")
    if report["mode"] == "demo":
        st.warning("DEMO: Bu sonuç tamamen örnek veridir; gerçek bir tehdit değerlendirmesi değildir.")
    st.code(report["indicator"]["value"], language=None)
    meta = st.columns([1, 2, 2])
    meta[0].caption(f"TÜR · {report['indicator']['type'].upper()}")
    meta[1].caption(f"KAYNAK · {report['source']}")
    retrieved = datetime.fromisoformat(report["retrieved_at"]).strftime("%d.%m.%Y %H:%M:%S UTC")
    meta[2].caption(f"ALINMA ZAMANI · {retrieved}")
    if report["status"] == "not_found":
        st.warning("Bu IP için kaynakta kayıt bulunamadı. Bu durum IP'nin güvenli olduğunu göstermez.")
    elif report["indicator"]["type"] == "ip":
        data = report["data"]
        a, b, c = st.columns(3)
        a.metric("Gözlenen port", len(data["ports"]))
        b.metric("Host adı", len(data["hostnames"]))
        c.metric("Olası açık kaydı", len(data["vulns"]))
        network, vulnerabilities, context = st.tabs(["Ağ bulguları", "Olası güvenlik açıkları", "Servis bağlamı"])
        for panel, fields in ((network, (("Portlar", "ports"), ("Host adları", "hostnames"))), (vulnerabilities, (("CVE kayıtları", "vulns"),)), (context, (("Servis / ürün tanımları (CPE)", "cpes"), ("Etiketler", "tags")))):
            with panel:
                for title, field in fields:
                    st.markdown(f"**{title}**")
                    if data[field]:
                        st.dataframe({title: data[field]}, hide_index=True, width="stretch")
                    else:
                        st.caption("Bu alan için kaynak kaydı bulunmuyor.")
    else:
        data = report["data"]
        a, b, c = st.columns(3)
        a.metric("Zararlı tespiti (örnek)", data["malicious"])
        b.metric("Şüpheli tespiti (örnek)", data["suspicious"])
        c.metric("Tespit yok (örnek)", data["undetected"])
        st.json(data)
    with st.expander("Analist notları ve veri kapsamı"):
        st.write(report["score_note"])
        if report["mode"] == "live":
            st.write("Pasif kaynak sorgusu; aktif tarama yapılmaz. InternetDB haftalık güncellenir. Sonuç bir saate kadar önbellekten gelebilir; alınma zamanı tarama zamanı değildir.")
            st.write("Açık port veya metadata üzerinden bildirilen olası CVE, kötü amaçlı faaliyet kanıtı değildir.")
    with st.expander("Rapor verisi · JSON"):
        st.json(report)


st.markdown('<div class="eyebrow">CTI / GÖSTERGE ANALİZİ</div>', unsafe_allow_html=True)
st.title("Analist çalışma alanı")
st.markdown('<div class="subtitle">Gösterge sorgulama, kaynak bulgularını inceleme ve yapılandırılmış raporlama.</div>', unsafe_allow_html=True)

with st.sidebar:
    st.markdown('<div class="brand">IoC Platform <small>v0.1</small></div>', unsafe_allow_html=True)
    st.caption("Threat Intelligence Workspace")
    st.divider()
    st.markdown('<div class="section-label">ÇALIŞMA ALANI</div>', unsafe_allow_html=True)
    mode = st.radio("Kaynak seçimi", ["Anahtarsız canlı IP sorgusu", "Demo / örnek veri"])
    st.divider()
    st.markdown('<div class="section-label">KAYNAK YAPILANDIRMASI</div><div class="source-row"><strong>InternetDB</strong><span>Anahtarsız</span></div><div class="source-row"><strong>VirusTotal</strong><span>Planlanan</span></div><div class="source-row"><strong>AbuseIPDB</strong><span>Planlanan</span></div>', unsafe_allow_html=True)
    st.caption("Kaynak listesi bağlantı sağlığı göstergesi değildir.")
    st.divider()
    with st.expander("Kaynak ve kullanım bilgisi"):
        st.markdown("[InternetDB dokümantasyonu](https://internetdb.shodan.io/)")
        st.caption("Ticari olmayan kullanım için ücretsiz. Canlı sorgulanan IP Shodan'a gönderilir. Risk skoru, kalıcı geçmiş ve IDS çıktıları sonraki aşamalardır.")
    st.caption("YEREL OTURUM · Sonuçlar kalıcı saklanmaz")

if mode == "Demo / örnek veri":
    with st.form("demo_form"):
        st.subheader("Örnek veri incelemesi")
        st.caption("Çevrimdışı sunum senaryoları. Gerçek istihbarat verisi içermez.")
        sample = st.selectbox("Örnek senaryo", list(SAMPLES))
        submitted = st.form_submit_button("Örneği göster", type="primary")
    if submitted:
        st.session_state["demo_report"] = demo_report(sample)
    if "demo_report" in st.session_state:
        render_report(st.session_state["demo_report"])
else:
    with st.form("live_form"):
        st.subheader("Gösterge sorgusu")
        st.caption("PASİF SORGULAMA / INTERNETDB")
        raw = st.text_input("IP, domain veya hash", placeholder="Örnek: 1.1.1.1", max_chars=254)
        submitted = st.form_submit_button("Sorgula", type="primary")
        st.caption("Canlı veri: genel IP adresleri. Domain ve hash girdileri doğrulanır; canlı kaynak entegrasyonu henüz mevcut değildir.")
    if submitted:
        st.session_state.pop("live_report", None)
        try:
            indicator = parse_indicator(raw)
            st.caption(f"Algılanan tür: {indicator.algorithm or indicator.kind.upper()} · {indicator.value}")
            if indicator.kind != "ip":
                st.warning("Girdi geçerli; ancak canlı domain/hash analizi için VirusTotal entegrasyonu gerekiyor. Şimdilik demo modunda örneğini görebilirsiniz.")
            elif not indicator.is_public_ip:
                st.warning("Özel, yerel veya ayrılmış IP adresleri canlı sorgulanmaz. Genel bir IP adresi girin.")
            else:
                with st.spinner("InternetDB sorgulanıyor…"):
                    st.session_state["live_report"] = cached_lookup(indicator.value)
        except (ValueError, SourceError) as exc:
            st.error(str(exc))
    if "live_report" in st.session_state:
        render_report(st.session_state["live_report"])

report_key = "demo_report" if mode == "Demo / örnek veri" else "live_report"
if report_key not in st.session_state:
    st.markdown('<div class="empty-state"><div class="eyebrow">İNCELEME ALANI</div><h3>Henüz gösterge seçilmedi</h3><p>İncelemeyi başlatmak için yukarıdan bir sorgu çalıştırın. Kaynak bulguları, veri kapsamı ve indirilebilir rapor bu alanda görüntülenir.</p></div>', unsafe_allow_html=True)
st.markdown('<div class="footnote">IoC PLATFORM / CTI WORKSPACE · v0.1</div>', unsafe_allow_html=True)
