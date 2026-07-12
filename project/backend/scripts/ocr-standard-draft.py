"""将扫描或字体映射异常的国家标准转换为带页码和质量标记的条款草稿。

本脚本只生成审核草稿，不写入正式法规表，也不启用任何隐患规则。
运行环境需要安装 pypdfium2、rapidocr、onnxruntime、numpy 和 Pillow。
"""

import argparse
import json
import re
from pathlib import Path

import numpy as np
import pypdfium2 as pdfium
from rapidocr import RapidOCR


CLAUSE_START = re.compile(r"^\s*(\d+(?:\.\d+){0,5})\s*(.*)$")
ARTICLE_START = re.compile(r"^\s*(第[一二三四五六七八九十百千万零〇两\d]+条)\s*(.*)$")
NORMATIVE_WORDS = ("应", "应当", "不得", "严禁", "必须", "不应", "宜")


def normalize_line(text: str) -> str:
    """统一空白符，但不修改数字、单位和规范性措辞。"""
    return re.sub(r"\s+", " ", str(text or "")).strip()


def clause_match(line: str):
    """识别数字条款号或中文法条号。"""
    match = CLAUSE_START.match(line) or ARTICLE_START.match(line)
    if not match:
        return None
    clause_no = match.group(1)
    remainder = normalize_line(match.group(2))
    # 目录中的省略号不是正文条款，避免把目录错误写成正式草稿。
    if "……" in remainder or "...." in remainder:
        return None
    # 页码、年份和只有一级数字的目录标题不是可导入的条款候选。
    if not remainder:
        return None
    if re.fullmatch(r"(?:19|20)\d{2}", remainder):
        return None
    if re.fullmatch(r"\d{1,3}", clause_no):
        return None
    return clause_no, remainder


def page_quality(lines, scores):
    """计算页面 OCR 质量并标记必须人工复核的风险。"""
    text = " ".join(lines)
    flags = []
    if not lines:
        flags.append("empty_page")
    if scores and min(scores) < 0.65:
        flags.append("low_ocr_confidence")
    if re.search(r"\d[,.，。]?\d|\d+\s*(mm|MPa|V|m|kg|%|℃)", text, re.I):
        flags.append("numeric_or_unit")
    if any(word in text for word in NORMATIVE_WORDS):
        flags.append("normative_word")
    if "表" in text or "附录" in text or "图" in text:
        flags.append("table_or_figure_possible")
    if text.count("GB") > 2:
        flags.append("repeated_header_or_footer_possible")
    return {
        "ocr_confidence": round(sum(scores) / len(scores), 4) if scores else 0,
        "quality_flags": sorted(set(flags)),
    }


def process_pdf(pdf_path: Path, output_dir: Path, engine: RapidOCR):
    """处理单个 PDF，输出逐页 OCR 和条款候选 JSONL。"""
    document_key = pdf_path.stem.replace("+", "_")
    page_dir = output_dir / f"{document_key}_pages"
    page_dir.mkdir(parents=True, exist_ok=True)
    draft_path = output_dir / f"{document_key}_clause_drafts.jsonl"
    page_records = []
    clause_records = []

    document = pdfium.PdfDocument(str(pdf_path))
    for page_index in range(len(document)):
        page = document[page_index]
        bitmap = page.render(scale=2.5)
        image = np.asarray(bitmap.to_pil())
        result = engine(image)
        lines = [normalize_line(text) for text in (result.txts or []) if normalize_line(text)]
        scores = [float(score) for score in (result.scores or [])]
        quality = page_quality(lines, scores)
        page_no = page_index + 1
        raw_record = {
            "source_file": pdf_path.name,
            "page_no": page_no,
            "lines": lines,
            **quality,
        }
        page_records.append(raw_record)

        current = None
        for line in lines:
            match = clause_match(line)
            if match:
                if current:
                    clause_records.append(current)
                clause_no, remainder = match
                current = {
                    "source_file": pdf_path.name,
                    "page_no": page_no,
                    "clause_no": clause_no,
                    "content_lines": [remainder] if remainder else [],
                    "page_ocr_confidence": quality["ocr_confidence"],
                    "quality_flags": quality["quality_flags"],
                }
            elif current:
                current["content_lines"].append(line)
        if current:
            clause_records.append(current)

    for record in clause_records:
        content = normalize_line(" ".join(record.pop("content_lines", [])))
        flags = set(record.pop("quality_flags", []))
        if len(content) < 20:
            flags.add("short_candidate")
        if any(token in content for token in ("表", "附录", "图")):
            flags.add("table_or_figure_possible")
        record["content"] = content
        record["ocr_confidence"] = record.pop("page_ocr_confidence", 0)
        record["quality_flags"] = sorted(flags)
        record["manual_review_required"] = True

    with draft_path.open("w", encoding="utf-8", newline="\n") as handle:
        for record in clause_records:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")
    with (page_dir / "pages.jsonl").open("w", encoding="utf-8", newline="\n") as handle:
        for record in page_records:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")

    low_pages = sum("low_ocr_confidence" in item["quality_flags"] for item in page_records)
    return {
        "source_file": pdf_path.name,
        "pages": len(page_records),
        "clause_candidates": len(clause_records),
        "low_confidence_pages": low_pages,
        "draft_path": str(draft_path),
    }


def main():
    parser = argparse.ArgumentParser(description="生成标准条款 OCR 审核草稿")
    parser.add_argument("pdf", nargs="+", type=Path, help="待处理 PDF")
    parser.add_argument("--output", type=Path, help="草稿输出目录")
    parser.add_argument("--render-page", type=int, help="只渲染指定页码，不执行 OCR")
    parser.add_argument("--render-output", type=Path, help="原页 PNG 输出路径")
    args = parser.parse_args()

    if args.render_page:
        if not args.render_output:
            parser.error("使用 --render-page 时必须指定 --render-output")
        pdf_path = args.pdf[0]
        document = pdfium.PdfDocument(str(pdf_path))
        if args.render_page < 1 or args.render_page > len(document):
            raise ValueError(f"页码超出范围：{args.render_page}")
        args.render_output.parent.mkdir(parents=True, exist_ok=True)
        page = document[args.render_page - 1]
        page.render(scale=2.5).to_pil().save(args.render_output, format="PNG")
        print(json.dumps({"page_no": args.render_page, "output": str(args.render_output)}, ensure_ascii=False))
        return

    if not args.output:
        parser.error("执行 OCR 时必须指定 --output")
    args.output.mkdir(parents=True, exist_ok=True)

    engine = RapidOCR()
    summary = []
    for pdf_path in args.pdf:
        if not pdf_path.exists():
            raise FileNotFoundError(f"找不到标准文件：{pdf_path}")
        summary.append(process_pdf(pdf_path, args.output, engine))

    summary_path = args.output / "summary.json"
    summary_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
