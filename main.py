"""IoC Platform — yerel CTI çalışma alanı."""

import os
import sqlite3

import streamlit as st

from modules.providers import PROVIDERS, STATUS_LABELS
from services.analysis import analyze
from storage.database import Database, STATES, DEFAULT_PATH
from ui.components import date_label, empty, hero, render_analysis, source_comparison
from utils.indicators import parse_indicator
from utils.evidence import REPORT_LABELS
from utils.presentation import STYLES

st.set_page_config(page_title="IoC Platform | Intelligence Workspace", layout="wide", initial_sidebar_state="auto")
st.markdown(STYLES, unsafe_allow_html=True)


def load_keys():
    keys = {}
    for name, config in PROVIDERS.items():
        if not config["key"]:
            continue
        default = os.environ.get(config["key"], "")
        if not default:
            try:
                default = st.secrets.get(config["key"], "")
            except (FileNotFoundError, st.errors.StreamlitSecretNotFoundError):
                default = ""
        keys[name] = st.session_state.get(f"secret_{name}", default)
    return keys


def run_analysis(raw, selected, keys, database, force, *, persist=True):
    progress = st.progress(0, text="Gösterge doğrulanıyor…")
    partial = st.empty()
    completed = []

    def received(item):
        completed.append(item)
        if persist:
            with partial.container():
                st.caption("Geçici bulgular — sorgu devam ediyor; nihai değerlendirme değil.")
                source_comparison(completed)

    try:
        outcome = analyze(raw, selected, keys, database, force,
                              lambda index, total, name: progress.progress(index / total, text=f"{name} sorgulanıyor · {index}/{total} kaynak tamamlandı"), persist=persist, on_source_result=received)
        if persist:
            st.session_state["active_analysis"] = outcome
            report = database.get(outcome)["report"]
        else:
            report = outcome
        progress.progress(1.0, text="Sorgu tamamlandı.")
        last = st.session_state.get("last_sources", {}).copy()
        last.update({s["provider"]: s for s in report["sources"]})
        st.session_state["last_sources"] = last
        return outcome
    except ValueError as exc:
        st.error(str(exc))
    except sqlite3.Error:
        st.error("Yerel veritabanına erişilemedi. Veri klasörünün yazılabilir olduğunu kontrol edin.")
    finally:
        progress.empty()
        partial.empty()


try:
    database = Database(os.environ.get("IOC_DATABASE_PATH", str(DEFAULT_PATH)))
except (OSError, sqlite3.Error):
    st.error("Çalışma alanı açılamadı. Veri klasörü için yazma iznini kontrol edin.")
    st.stop()
keys = load_keys()


def retry_source(raw, provider):
    if run_analysis(raw, [provider], keys, database, True):
        st.session_state["open_new_analysis"] = True
        st.rerun()


def set_example(value):
    st.session_state["indicator_input"] = value


def new_analysis():
    st.session_state.pop("active_analysis", None)
    st.session_state["indicator_input"] = ""


def clear_filters():
    for key in ("history_query", "history_kind", "history_state", "history_result", "history_from", "history_to", "history_sort", "history_filters", "history_page"):
        st.session_state.pop(key, None)


if st.session_state.pop("open_new_analysis", False):
    st.session_state["page"] = "Analiz"

with st.sidebar:
    st.markdown('<div class="brand"><div><div class="brand-name">IoC Platform</div><div class="brand-sub">Threat Intelligence Workbench</div></div></div>', unsafe_allow_html=True)
    page = st.radio("Çalışma alanı", ["Analiz", "Geçmiş", "Kaynaklar"], label_visibility="collapsed", key="page")
    st.markdown('<div class="section-label">KAYNAK YAPILANDIRMASI</div>', unsafe_allow_html=True)
    for name, config in PROVIDERS.items():
        label = "Anahtarsız" if not config["key"] else ("Tanımlı" if keys.get(name) else "Anahtar yok")
        st.markdown(f'<div class="sidebar-source">{config["name"]}<span>{label}</span></div>', unsafe_allow_html=True)
    st.caption("Yapılandırma durumu; bağlantı sağlığı değildir.")
    st.divider()
    st.caption("YEREL ÇALIŞMA ALANI · v0.2")
    st.caption("Analizler bu bilgisayarda saklanır.")

if "notice" in st.session_state:
    st.success(st.session_state.pop("notice"))

try:
    if page == "Analiz":
        hero("THREAT INTELLIGENCE WORKBENCH", "Gösterge araştır", "Bulguyu, belirsizliği ve kaynakların durumunu tek çalışma alanında inceleyin.")
        if st.session_state.get("active_analysis"):
            st.button("Yeni analiz", on_click=new_analysis)
        raw = st.text_input("Gösterge", placeholder="IP, example[.]com veya dosya hash’i", max_chars=2048, key="indicator_input")
        indicator = None
        error = None
        if raw.strip():
            try:
                indicator = parse_indicator(raw)
                if indicator.kind == "ip" and not indicator.is_public_ip:
                    raise ValueError("Canlı analiz için genel kullanıma açık bir IP adresi girin.")
            except ValueError as exc:
                error = str(exc)
                st.error(error)
            else:
                type_label = {"domain": "Domain", "hash": indicator.algorithm, "ip": "IPv6" if ":" in indicator.value else "IPv4"}[indicator.kind]
                st.caption(f"Algılanan tür: {type_label}")
                if raw.strip() != indicator.value:
                    st.caption("Sorgulanacak normalleştirilmiş değer")
                    st.code(indicator.value, language=None, wrap_lines=True)
        if not st.session_state.get("active_analysis"):
            st.caption("Desteklenenler: IPv4 / IPv6 · Domain · MD5 / SHA1 / SHA256. URL sorgusu ikinci aşamada eklenecek.")
            ex1, ex2, ex3 = st.columns(3)
            ex1.button("IP örneği: 1.1.1.1", on_click=set_example, args=("1.1.1.1",))
            ex2.button("Domain örneği: example[.]com", on_click=set_example, args=("example[.]com",))
            ex3.button("SHA256 örneği", on_click=set_example, args=("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",))
            st.caption("Örnekler yalnızca alanı doldurur; sorgu göndermez.")
        applicable = [name for name, config in PROVIDERS.items() if indicator is None or indicator.kind in config["types"]]
        defaults = [name for name in applicable if not PROVIDERS[name]["key"] or keys.get(name)]
        a, b = st.columns([3, 2])
        with a:
            selected = st.multiselect("İstihbarat kaynakları", applicable, default=defaults,
                                      format_func=lambda name: PROVIDERS[name]["name"] + (" · Anahtar gerekli" if PROVIDERS[name]["key"] and not keys.get(name) else ""))
        with b:
            force = st.checkbox("Önbelleği atla ve yeniden sorgula", help="Yeni istek kotadan düşer; bekleme sınırları geçerlidir.")
        if not defaults and indicator:
            st.info("Bu gösterge için yapılandırılmış kaynak yok. Kaynaklar ekranından API anahtarınızı tanımlayın.")
        submitted = st.button("Analizi başlat", type="primary", disabled=bool(error))
        st.caption("Gösterge seçilen kaynaklara gönderilir. Dosya yüklenmez; hedef IP veya domaine bağlantı kurulmaz.")
        if submitted:
            st.session_state.pop("active_analysis", None)
            run_analysis(raw, selected, keys, database, force)
        if st.session_state.get("active_analysis"):
            render_analysis(database, st.session_state["active_analysis"], retry_source)
        else:
            recent = database.list(limit=5)
            if recent:
                st.subheader("Son analizler")
                for item in recent:
                    st.code(item["indicator"], language=None, wrap_lines=True)
                    if st.button(f"{date_label(item['created_at'])} · {item['state']} · Aç", key=f"recent_{item['id']}"):
                        st.session_state["active_analysis"] = item["id"]
                        st.rerun()
            else:
                empty("İlk incelemenizi başlatın", "Bir gösterge girin ve kaynak seçin. Kaynak bulguları burada, incelemeleriniz geçmişte görünecek.")

    elif page == "Geçmiş":
        hero("WORKSPACE / HISTORY", "Geçmiş", "Önceki sorgulara dönün, inceleme durumlarını takip edin ve analist değerlendirmelerinizi yönetin.")
        a, b, c = st.columns([3, 1, 2])
        query = a.text_input("Gösterge veya etiket ara", key="history_query")
        kind = b.selectbox("Gösterge türü", ["Tümü", "ip", "domain", "hash"], key="history_kind")
        state = c.selectbox("İnceleme durumu filtresi", ["Tümü", *STATES], key="history_state")
        a, b, c, d = st.columns(4)
        date_from = a.date_input("Başlangıç · UTC", value=None, key="history_from")
        date_to = b.date_input("Bitiş · UTC (dahil)", value=None, key="history_to")
        result_status = c.selectbox("Sorgu sonucu", ["Tümü", *REPORT_LABELS], format_func=lambda value: REPORT_LABELS.get(value, value), key="history_result")
        sort = d.selectbox("Sıralama", ["newest", "oldest", "indicator"], format_func=lambda value: {"newest": "En yeni", "oldest": "En eski", "indicator": "Gösterge A–Z"}[value], key="history_sort")
        st.button("Filtreleri temizle", on_click=clear_filters)
        if date_from and date_to and date_from > date_to:
            st.error("Başlangıç tarihi bitiş tarihinden sonra olamaz.")
            st.stop()
        active = [label for label in (f"Arama: {query}" if query else "", f"Tür: {kind}" if kind != "Tümü" else "", f"İnceleme: {state}" if state != "Tümü" else "", f"Sonuç: {REPORT_LABELS.get(result_status)}" if result_status != "Tümü" else "", f"Başlangıç: {date_from}" if date_from else "", f"Bitiş: {date_to}" if date_to else "") if label]
        st.text("Aktif filtreler: " + (" · ".join(active) if active else "Yok"))
        options = dict(result_status=result_status, date_from=date_from, date_to=date_to)
        filters = (query, kind, state, result_status, date_from, date_to, sort)
        if st.session_state.get("history_filters") != filters:
            st.session_state["history_filters"] = filters
            st.session_state["history_page"] = 1
        total = database.count(query, kind, state, **options)
        pages = max(1, (total + 49) // 50)
        st.session_state["history_page"] = min(st.session_state.get("history_page", 1), pages)
        page_number = st.number_input("Sayfa", min_value=1, max_value=pages, step=1, key="history_page")
        rows = database.list(query, kind, state, limit=50, offset=(page_number - 1) * 50, sort=sort, **options)
        if rows:
            st.caption(f"{total} eşleşme · Sayfa {page_number}/{pages}. Her sorgu ayrı bir analiz kaydıdır.")
            st.dataframe([{"Gösterge": r["indicator"], "Tür": r["kind"], "Sorgu sonucu": REPORT_LABELS.get(r["result_status"], "Bilinmiyor"), "İnceleme": r["state"], "Etiketler": r["tags"], "Tarih": date_label(r["created_at"])} for r in rows], hide_index=True, width="stretch")
            labels = {r["id"]: f"{r['indicator']} · {date_label(r['created_at'])} · {r['id'][:8]}" for r in rows}
            selected_id = st.selectbox("Analizi aç", list(labels), format_func=labels.get)
            record = database.get(selected_id)
            if st.button("Aynı göstergeyi yeniden sorgula"):
                new_id = run_analysis(record["indicator"], [s["provider"] for s in record["report"]["sources"]], keys, database, True)
                if new_id:
                    st.session_state["open_new_analysis"] = True
                    st.rerun()
            render_analysis(database, selected_id, retry_source)
            with st.expander("Kaydı kaldır"):
                st.caption("Bu kayıt ve ona bağlı notlar silinir. Kaynak önbelleği ayrı tutulur.")
                confirmed = st.checkbox("Bu kaydı ve notlarını kalıcı silmeyi onaylıyorum", key=f"confirm_{selected_id}")
                if st.button("Bu analizi sil", key=f"delete_{selected_id}", disabled=not confirmed):
                    database.delete(selected_id)
                    if st.session_state.get("active_analysis") == selected_id:
                        st.session_state.pop("active_analysis")
                    st.session_state["notice"] = "Analiz kaydı silindi."
                    st.rerun()
        else:
            empty("Kayıt bulunamadı", "İlk analizinizi oluşturun veya arama filtrelerini değiştirin.")

    else:
        hero("CONFIGURATION / SOURCES", "İstihbarat kaynakları", "Kendi API anahtarlarınızı tanımlayın. Kaynak yanıtlarını son sorgu durumları üzerinden takip edin.")
        for name, config in PROVIDERS.items():
            with st.container(border=True):
                st.subheader(config["name"])
                if not config["key"]:
                    st.caption("Anahtar gerektirmez · IP ağ görünürlüğü · Ticari olmayan kullanım için ücretsiz")
                else:
                    st.caption("IP / domain / hash · ücretsiz Public API" if name == "virustotal" else "IP kötüye kullanım verileri · ücretsiz hesap")
                    st.link_button("Ücretsiz hesap / API anahtarı", "https://www.virustotal.com/gui/join-us" if name == "virustotal" else "https://www.abuseipdb.com/account/api")
                    with st.form(f"key_form_{name}"):
                        secret = st.text_input("API anahtarı", value=keys.get(name, ""), type="password", key=f"key_input_{name}")
                        if st.form_submit_button("Oturumda uygula", key=f"apply_{name}"):
                            st.session_state[f"secret_{name}"] = secret.strip()
                            st.session_state["notice"] = f"{config['name']} yapılandırması güncellendi."
                            st.rerun()
                    st.caption("Bu alanda girilen anahtar yalnızca tarayıcı oturumunun sunucu belleğinde tutulur; veritabanına yazılmaz. Kalıcı tanımlama için README’deki ortam değişkenlerini kullanın.")
                if st.button("Kaynağı test et", key=f"test_{name}"):
                    test_report = run_analysis("1.1.1.1", [name], keys, database, False, persist=False)
                    if test_report:
                        test_result = test_report["sources"][0]
                        if test_result["status"] == "ok":
                            st.success("Kaynak verisi alındı." + (" Önbellekteki sonuç kullanıldı." if test_result["cached"] else " Bağlantı doğrulandı."))
                        else:
                            st.warning(test_result["message"])
                st.caption("Test, 1.1.1.1 için sorgu yapar; analiz geçmişine kaydedilmez. Güncel önbellek varsa kullanılır; yeni istek kotadan düşer.")
                last = st.session_state.get("last_sources", {}).get(name)
                if last:
                    st.caption(f"Son oturum sorgusu: {STATUS_LABELS[last['status']]} · {date_label(last['retrieved_at'])}")
                    if last["message"]:
                        st.write(last["message"])
                else:
                    st.caption("Bu oturumda henüz sorgulanmadı.")
        with st.expander("Kota ve önbellek politikası"):
            st.write("VirusTotal: en az 16 saniye aralık, yerel olarak günde en fazla 500 istek. AbuseIPDB: günde en fazla 1.000 istek. InternetDB için uygulama koruması: saniyede en fazla bir ve günde 1.000 istek.")
            st.write("Sayaçlar UTC gününe göre ve bu bilgisayardaki kullanım üzerinden tutulur; hesabın diğer uygulamalardaki tüketimini göstermez. Kaynağın döndürdüğü kota kısıtları ayrıca uygulanır.")
            st.write("Başarılı sonuçlar bir saat, bulunamayan kayıtlar beş dakika saklanır. Yeniden sorgulama da kota kurallarına tabidir. VirusTotal Public API ticari kullanım için tasarlanmamıştır.")

except sqlite3.Error:
    st.error("Yerel veritabanı işlemi tamamlanamadı. Veritabanı kilidini ve yazma iznini kontrol edip yeniden deneyin.")

st.markdown('<div class="footer">IoC PLATFORM / LOCAL Threat Intelligence Workbench / v0.2</div>', unsafe_allow_html=True)
