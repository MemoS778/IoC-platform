"""Kaynak kartları, analiz ayrıntısı ve dışa aktarma."""

from datetime import datetime, timezone
from html import escape
import sqlite3

import streamlit as st

from modules.providers import PROVIDERS, STATUS_LABELS
from storage.database import STATES
from utils.reports import export_csv, export_json
from utils.evidence import evidence_summary, source_finding, REPORT_LABELS


def hero(label, title, subtitle):
    st.markdown(f'<div class="hero"><div class="eyebrow">{escape(label)}</div><h1>{escape(title)}</h1><p>{escape(subtitle)}</p></div>', unsafe_allow_html=True)


def empty(title, text):
    st.markdown(f'<div class="empty-state"><h3>{escape(title)}</h3><p>{escape(text)}</p></div>', unsafe_allow_html=True)


def date_label(value):
    if not value:
        return "Kaynak bildirmedi"
    try:
        parsed = datetime.fromisoformat(value)
        if parsed.tzinfo is None:
            return parsed.strftime("%d.%m.%Y %H:%M (saat dilimi belirtilmedi)")
        return parsed.astimezone(timezone.utc).strftime("%d.%m.%Y %H:%M UTC")
    except (ValueError, TypeError):
        return str(value)


def source_comparison(sources):
    """Bir semantik tablo; dar ekranlarda etiketli kaynak bloklarına dönüşür."""
    rows = []
    for source in sources:
        status = source["status"]
        icon = "✓" if status == "ok" else ("—" if status == "not_found" else "⚠")
        tone = "received" if status == "ok" else ("neutral" if status == "not_found" else "attention")
        channel = " · Önbellek" if source.get("cached") else ""
        timing = f"{'Veri alındı' if status == 'ok' else 'Deneme'}: {date_label(source.get('retrieved_at'))}"
        timing += f"\nKaynak analizi: {date_label(source.get('source_updated_at'))}"
        if source.get("retry_at"):
            timing += f"\nYeniden deneme: {date_label(source['retry_at'])}"
        rows.append(f'<tr><th scope="row">{escape(PROVIDERS[source["provider"]]["name"])}</th>'
                    f'<td data-label="Sorgu durumu"><span class="status {tone}">{icon} {escape(STATUS_LABELS[status] + channel)}</span></td>'
                    f'<td data-label="Bulgular">{escape(source_finding(source))}</td>'
                    f'<td data-label="Zaman / kapsam">{escape(timing).replace(chr(10), "<br>")}</td></tr>')
    st.markdown('<div class="source-comparison"><table><caption>Kaynak karşılaştırması</caption>'
                '<thead><tr><th scope="col">Kaynak</th><th scope="col">Sorgu durumu</th><th scope="col">Bulgular</th><th scope="col">Zaman / kapsam</th></tr></thead>'
                '<tbody>' + ''.join(rows) + '</tbody></table></div>', unsafe_allow_html=True)


def fields(data, names):
    rows = []
    for key, label in names:
        value = data.get(key)
        if value is not None:
            rows.append({"Alan": label, "Değer": str(value)})
    if rows:
        st.dataframe(rows, hide_index=True, width="stretch")
    else:
        st.caption("Kaynak bu alanlar için bilgi bildirmedi.")


def source_detail(source):
    if source["status"] != "ok":
        st.info(source["message"] or STATUS_LABELS[source["status"]])
        return
    data = source["data"]
    provider = source["provider"]
    if provider == "internetdb":
        st.caption("Pasif ağ görünürlüğü. Kayıtlar haftalık güncellenir; aktif tarama yapılmaz.")
        columns = st.columns(3)
        for col, key, label in zip(columns, ("ports", "hostnames", "vulns"), ("Gözlenen port", "Host adı", "Olası açık kaydı")):
            col.metric(label, len(data[key]) if data.get(key) is not None else "—")
        left, right = st.columns([1, 2])
        for col, keys in ((left, (("ports", "Portlar"), ("tags", "Etiketler"))),
                          (right, (("hostnames", "Host adları"), ("cpes", "Ürün / servis tanımları"), ("vulns", "Olası güvenlik açıkları")))):
            with col:
                for key, title in keys:
                    st.markdown(f"**{title}**")
                    if data.get(key):
                        st.dataframe({title: data[key]}, hide_index=True, width="stretch")
                    else:
                        st.caption("Kaynak alanı bildirmedi." if data.get(key) is None else "Kaynak listesi boş.")
        st.caption("Port veya metadata kaynaklı CVE kaydı, kötü amaçlı faaliyet kanıtı değildir.")
    elif provider == "virustotal":
        stats = data.get("stats")
        if stats is not None:
            cols = st.columns(4)
            for col, key, label in zip(cols, ("malicious", "suspicious", "harmless", "undetected"), ("Zararlı tespiti", "Şüpheli tespiti", "Zararsız sınıflaması", "Tespit yok")):
                col.metric(label, stats.get(key, "—"))
        else:
            st.info("Kaynak tespit istatistiği bildirmedi.")
        st.caption(f"Kaynak analiz zamanı: {date_label(source['source_updated_at'])}. Tespit yok, güvenli olduğu anlamına gelmez.")
        fields(data, (("reputation", "Topluluk itibarı"), ("country", "Ülke"), ("asn", "ASN"), ("as_owner", "AS sahibi"), ("categories", "Kategoriler"), ("type_description", "Dosya türü"), ("size", "Boyut (bayt)"), ("meaningful_name", "Dosya adı"), ("sha256", "SHA256")))
        if data.get("whois"):
            with st.expander("WHOIS kaydı"):
                st.text(str(data["whois"]))
    else:
        a, b, c = st.columns(3)
        a.metric("AbuseIPDB abuseConfidenceScore", data.get("abuseConfidenceScore") if data.get("abuseConfidenceScore") is not None else "—")
        b.metric("Rapor sayısı · 90 gün", data.get("totalReports") if data.get("totalReports") is not None else "—")
        c.metric("Farklı bildirimci", data.get("numDistinctUsers") if data.get("numDistinctUsers") is not None else "—")
        st.caption("0–100 kaynak ölçümü; platformun risk veya değerlendirme güveni puanı değildir.")
        fields(data, (("countryCode", "Ülke"), ("isp", "ISP"), ("usageType", "Kullanım türü"), ("domain", "İlişkili domain"), ("lastReportedAt", "Son rapor"), ("isTor", "Tor çıkışı")))


def render_analysis(database, analysis_id, retry=None):
    record = database.get(analysis_id)
    if record is None:
        empty("Kayıt bulunamadı", "Bu analiz silinmiş olabilir.")
        return
    report = record["report"]
    sources = report["sources"]
    summary = evidence_summary(sources)
    st.divider()
    st.subheader("Analiz sonucu")
    st.code(record["indicator"], language=None, wrap_lines=True)
    original = report["indicator"].get("original_input")
    if original and original != record["indicator"]:
        st.caption("Özgün girdi — üstte sorgulanan değer gösterilir")
        st.code(original, language=None, wrap_lines=True)
    st.caption(f"{record['kind'].upper()} · Analiz: {date_label(record['created_at'])} · {REPORT_LABELS.get(report['status'], report['status'])} · Kayıt {record['id'][:8]}")
    if report.get("demo"):
        st.info("DEMO · Kurgusal bulgular · Canlı sorgu değil")
    marker = '<p class="finding">! Kaynak tespiti / kötüye kullanım bildirimi var</p>' if summary["risk"] else ""
    st.markdown(f'<section class="evidence-summary" aria-label="Bulgu özeti">{marker}<strong>{escape(summary["headline"])}</strong>'
                f'<p>{escape(summary["coverage"])}</p><small>Birleşik risk veya değerlendirme güveni puanı hesaplanmıyor.</small></section>', unsafe_allow_html=True)
    for difference in summary["differences"]:
        st.warning(difference)
    st.caption("Sorgu zamanı verinin güncelliği değildir. Kaynağın bildirmediği zamanlar bilinmiyor; eksik alanlar sıfır kabul edilmez.")
    source_comparison(sources)
    with st.container(key="analysis_details"):
        evidence, review = st.columns([2, 1], gap="large")
    with evidence:
        st.subheader("Kaynak ayrıntıları")
        for source in sources:
            with st.expander(PROVIDERS[source["provider"]]["name"] + " · " + STATUS_LABELS[source["status"]], expanded=False):
                source_detail(source)
                if source.get("retry_at"):
                    st.caption("Yeniden deneme: " + date_label(source["retry_at"]))
                if source["status"] not in ("ok", "not_found") and retry:
                    if st.button("Bu kaynağı yeniden dene", key=f"retry_{analysis_id}_{source['provider']}"):
                        retry(record["indicator"], source["provider"])
        with st.expander("Rapor ve ham veri"):
            a, b = st.columns(2)
            a.download_button("JSON raporu", export_json(record), file_name=f"ioc-{analysis_id[:8]}.json", mime="application/json", width="stretch")
            b.download_button("CSV özeti", export_csv(record), file_name=f"ioc-{analysis_id[:8]}.csv", mime="text/csv", width="stretch")
            st.caption("CSV sorgu ve inceleme özetidir. Kaynak bulgularının tamamı JSON raporundadır.")
            st.json(report, expanded=False)
        history = database.list(kind=record["kind"], exact_indicator=record["indicator"], limit=6)
        previous = [r for r in history if r["id"] != analysis_id][:5]
        if previous:
            with st.expander("Aynı göstergenin geçmişi"):
                for item in previous:
                    if st.button(f"{date_label(item['created_at'])} · {item['state']} · {item['id'][:8]}", key=f"related_{item['id']}"):
                        st.session_state["active_analysis"] = item["id"]
                        st.session_state["open_new_analysis"] = True
                        st.rerun()
    with review:
        st.subheader("Önerilen sonraki adım")
        for action in summary["actions"]:
            st.write(action)
        st.caption("Yerel kayıtlarla eşleştirme analist tarafından yapılır; otomatik engelleme uygulanmaz.")
        st.subheader("Analist değerlendirmesi")
        with st.form(f"review_{analysis_id}"):
            state = st.selectbox("İnceleme durumu", STATES, index=STATES.index(record["state"]))
            st.caption("Tamamlandı, incelemenin durumudur; güvenli hükmü değildir.")
            tags = st.text_input("Etiketler", record["tags"], placeholder="phishing, olay-2026-01", max_chars=300)
            notes = st.text_area("Analist notu", record["notes"], height=160, max_chars=10000)
            if st.form_submit_button("Değerlendirmeyi kaydet", type="primary"):
                try:
                    database.update(analysis_id, state, notes, tags)
                except sqlite3.Error:
                    st.error("Değerlendirme kaydedilemedi. Notlarınızı koruyup yeniden deneyin.")
                else:
                    st.session_state["notice"] = "Analist değerlendirmesi kaydedildi."
                    st.rerun()
