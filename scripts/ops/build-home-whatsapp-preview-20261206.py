#!/usr/bin/env python3
"""Convert the approved NEIS Circle homepage artwork to a WhatsApp-friendly JPEG."""
from pathlib import Path
import argparse
from PIL import Image
EXPECTED_SIZE=(1200,630)
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--source",required=True)
    parser.add_argument("--output",required=True)
    args=parser.parse_args()
    source=Path(args.source); output=Path(args.output)
    if not source.is_file(): raise FileNotFoundError(source)
    with Image.open(source) as original:
        if original.format!="WEBP" or original.size!=EXPECTED_SIZE:
            raise ValueError(f"Unexpected approved artwork: {original.format} {original.size}")
        image=original.convert("RGB")
        output.parent.mkdir(parents=True,exist_ok=True)
        image.save(output,"JPEG",quality=91,optimize=True,progressive=False,subsampling=0)
    with Image.open(output) as check:
        if check.format!="JPEG" or check.size!=EXPECTED_SIZE:
            raise RuntimeError("Generated WhatsApp preview failed JPEG/dimension validation")
    payload=output.read_bytes()
    if not payload.startswith(b"\xff\xd8\xff") or len(payload)>900_000:
        raise RuntimeError("Generated WhatsApp preview failed file validation")
    print("WHATSAPP_HOME_PREVIEW=JPEG_1200x630")
    print("WHATSAPP_HOME_PREVIEW_BYTES="+str(len(payload)))
if __name__=="__main__": main()
