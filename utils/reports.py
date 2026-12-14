"""Taşınabilir JSON/CSV raporları."""

import csv
import io
import json


def export_json(record):
    return json.dumps({"analysis_id": record["id"], **record["report"],
                       "review": {"state": record["state"], "notes": record["notes"], "tags": record["tags"]}},
                      ensure_ascii=False, indent=2)


def export_csv(record):
    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(["indicator", "type", "analysis_time", "source", "status", "retrieved_at", "cached", "review_state", "tags", "notes"])
    for source in record["report"]["sources"]:
        row = [record["indicator"], record["kind"], record["created_at"], source["provider"],
               source["status"], source["retrieved_at"], source["cached"], record["state"], record["tags"], record["notes"]]
        # Elektronik tablolarda kullanıcı metninin formül olarak çalışmasını önle.
        writer.writerow(["'" + str(v) if str(v).lstrip().startswith(("=", "+", "-", "@")) else v for v in row])
    return "\ufeff" + output.getvalue()
