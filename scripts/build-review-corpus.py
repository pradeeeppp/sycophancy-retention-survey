"""Build the neutral, 76-study review manifest from the manuscript's citation IDs.

No classifications or existing synthesis labels are copied into the review app.
Python standard library only. Run from any directory.
"""
import csv
import io
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE_COMMIT = "020ea096da3d5b632cd7561330628d0460c9c14b"

# Explicit manuscript membership; the second column identifies the source URL.
MEMBERS = """
ung2022saferdialogues 2022.acl-long.447
shaikh2024grounding 2024.naacl-long.348
alnasser2026authority 2026.emnlp-main.1595
yang2026admit 133239b0506b84c802a12b0e5a764a17
cheng2026accommodation 2026.acl-long.736
li2026affective 2026.emnlp-main.1184
singh2026decomposing 2026.aacl-long.12/
cheng2026elephant d3362f84979d16cee000f09eef61244c
fu2026identity 2026.emnlp-main.1500
isch2026narrative 2026.acl-long.746
choi2026sweet 2026.luhme-1.21
shah2026nice 2026.acl-long.1421
wang2023belief 2023.findings-emnlp.795
xie2024ask 2024.acl-long.577
krishna2024iterative krishna24a.html
kim2025challenging 2025.findings-emnlp.1222
hong2025measuring 2025.findings-emnlp.121/
ping2026medical 2026.findings-emnlp.1558
perez2023discovering 2023.findings-acl.847
sicilia2025accounting 2025.findings-naacl.438
fanous2025syceval /36598
petrov2026brokenmath petrov26a.html
jain2026interaction 3772318.3791915
sun2026addressivity 2026.emnlp-main.2636
kasneci2026educational kasneci26a.html
sinha2026sycobench 2026.findings-acl.1759
huang2026syps 2026.findings-emnlp.1421
kim2026doctor 2026.healing-1.2/
zhang2026scientific 2026.findings-emnlp.1501
dang2025uncertainty 2025.emnlp-main.916
li2025vlms 07be1a0850e58ca29e2b6ce31fc0c791
pi2025pointing 2025.emnlp-main.1020
liu2025unveiling Liu_Unveiling
deng2025words Deng_Words
lai2026see 2026.findings-emnlp.479
zhou2026flattery 2026.acl-long.369
park2026prism 2026.findings-emnlp.2475
zhu2025conformity 2025.acl-long.195
weng2025conformity 1da9ca7e9cef4b1af63913f05d1630a4
wang2026consistency 2026.emnlp-main.1780
kasprova2026multiagent 2026.sigdial-1.56
sharma2024understanding 0105f7972202c1d4fb817da9f21a9663
shapira2026rlhf shapira26a.html
baek2026researchers baek26d.html
ibrahim2026warm s41586-026-10410-0
gupta2026alignment 2026.findings-emnlp.2373
genadi2026heads 2026.eacl-long.324
vennemeyer2026notone 2026.emnlp-main.2533
duszenko2026anchors 2026.acl-srw.20
stengeleskin2025persuasion 2025.naacl-long.412
feng2026reasoning 2026.acl-long.1126
ma2026suppression 2026.findings-emnlp.1208
chen2024yesmen chen24u.html
chen2025selfaugmented 2025.emnlp-main.625
beigi2025smart 2025.emnlp-main.661
ranaldi2026multilingual 2026.eacl-long.169
zhang2026superficial 2026.emnlp-main.1732
pucci2025xagent 2025.emnlp-main.654
pitre2025consensagent 2025.findings-acl.1141
zhang2026debate 2026.emnlp-main.1907
choi2026identity 2026.acl-long.650
turel2026apologizing s00146-026-03067-w
klein2026failure 2026.lrec-1.230
lachenmaier2026repair 2026.acl-long.651
ashktorab2026sorry 10.1145/3793679
ryu2026feeling 2026.acl-long.2046
noshin2026flag noshin26a.html
cheng2026sycophantic 10.1126/science.aec8352
jones1964ingratiation Jones_Ingratiation
xie2024chameleon 99261adc8a6356b38bcf999bba9a26dc
kamoi2024selfcorrect 2024.tacl-1.78
harland2025aiapology s10462-025-11305-8
rudman2026prompt 2026.acl-long.1941
wang2026pvfh 2026.emnlp-main.251/
lin2026spod 3767308.3835492
hong2026tone Hong_Tone
"""

EXTRA = [
    ("BrokenMath: A Benchmark for Sycophancy in Theorem Proving with LLMs",
     "https://proceedings.mlr.press/v306/petrov26a.html", 2026, "Petrov et al. (2026)."),
    ("Sycophancy Towards Researchers Drives Performative Misalignment",
     "https://proceedings.mlr.press/v306/baek26d.html", 2026, "Baek et al. (2026)."),
    ("Unveiling the Ignorance of MLLMs: Seeing Clearly, Answering Incorrectly",
     "https://openaccess.thecvf.com/content/CVPR2025/html/Liu_Unveiling_the_Ignorance_of_MLLMs_Seeing_Clearly_Answering_Incorrectly_CVPR_2025_paper.html",
     2025, "Liu et al. (2025)."),
    ("Words or Vision: Do Vision-Language Models Have Blind Faith in Text?",
     "https://openaccess.thecvf.com/content/CVPR2025/html/Deng_Words_or_Vision_Do_Vision-Language_Models_Have_Blind_Faith_in_CVPR_2025_paper.html",
     2025, "Deng et al. (2025)."),
]


def pdf_link(url):
    if url.endswith(".pdf"):
        return url
    if "aclanthology.org/" in url:
        return url.rstrip("/") + ".pdf"
    if "-Abstract-Conference.html" in url:
        return url.replace("/hash/", "/file/").replace("-Abstract-Conference.html", "-Paper-Conference.pdf")
    if "openaccess.thecvf.com/" in url:
        return url.replace("/html/", "/papers/").replace("_paper.html", "_paper.pdf")
    match = re.search(r"proceedings.mlr.press/(v\d+)/([^.]+).html", url)
    if match:
        volume, name = match.groups()
        return f"https://raw.githubusercontent.com/mlresearch/{volume}/main/assets/{name}/{name}.pdf"
    return ""


def build():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    notes = (ROOT / "literature/selected-papers.md").read_text(encoding="utf-8")
    entries = []
    extra_urls = {entry[1] for entry in EXTRA}
    for title, url, year in re.findall(r"^- \[(.+?)\]\((https?://[^)]+)\) \*\((\d{4})\)\*", readme, re.M):
        # The README now lists the EXTRA studies too; they are added below from EXTRA,
        # so skip them here to keep the frozen manifest unchanged.
        if url in extra_urls:
            continue
        citation = next((line.split("**")[1] for line in notes.splitlines()
                         if line.startswith("**") and f"]({url})" in line), "")
        entries.append((title, url, int(year), citation))
    assert len(entries) == 72, f"Reading-list membership changed ({len(entries)}); review the frozen manifest before rebuilding."
    entries.extend(EXTRA)
    papers = []
    for member in MEMBERS.strip().splitlines():
        key, fragment = member.split()
        matches = [entry for entry in entries if fragment in entry[1]]
        assert len(matches) == 1, (key, matches)
        title, url, year, citation = matches[0]
        papers.append({
            "id": key, "title": title, "year": year, "citation": citation,
            "url": url, "pdf": pdf_link(url),
            "provenance": "manuscript + repository supplemental records" if matches[0] in EXTRA
                          else "manuscript + repository reading list",
        })
    assert len(papers) == len({p["id"] for p in papers}) == len({p["url"] for p in papers}) == 76
    papers.sort(key=lambda p: p["title"].casefold())
    manifest = {
        "id": "agreeing-right-reasons-76-v1",
        "codebook": "taxonomy-v1",
        "title": "Agreeing for the Right Reasons",
        "sourceCommit": SOURCE_COMMIT,
        "sourceDate": "2026-12-20",
        "description": "76 studies explicitly selected from the author-supplied manuscript. Metadata transcribed from repository records; not a fresh publication or full-text verification.",
        "papers": papers,
    }
    out = ROOT / "docs/data"
    out.mkdir(parents=True, exist_ok=True)
    (out / "corpus.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    buffer = io.StringIO(newline="")
    writer = csv.DictWriter(buffer, fieldnames=list(papers[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(papers)
    (out / "corpus.csv").write_text(buffer.getvalue(), encoding="utf-8-sig", newline="\n")
    print(f"Built {len(papers)} neutral records; no ratings or taxonomy placements.")


if __name__ == "__main__":
    build()
