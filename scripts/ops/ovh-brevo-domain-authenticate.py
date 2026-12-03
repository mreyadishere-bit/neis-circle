#!/usr/bin/env python3
"""Authenticate the configured NEIS Circle sender domain in Brevo after DNS checks.
This changes only Brevo's domain-authentication state. It never sends email.
"""
import json
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path("/home/ubuntu/neis-supabase")
DOCKER = ["sudo", "-n", "/usr/bin/docker"]

def command(args):
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            text=True, cwd=ROOT, timeout=20)
    if result.returncode:
        raise RuntimeError("LOCAL_CONFIG_READ_FAILED")
    return result.stdout.strip()

def edge_env():
    raw = command(DOCKER + ["inspect", "--format", "{{json .Config.Env}}",
                            "supabase-edge-functions"])
    return dict(item.split("=", 1) for item in json.loads(raw) if "=" in item)

def brevo_request(key, method, path):
    request = urllib.request.Request(
        "https://api.brevo.com/v3/" + path,
        data=None,
        method=method,
        headers={
            "api-key": key,
            "accept": "application/json",
            "user-agent": "NEIS-Brevo-Domain-Authentication/1.0",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            raw = response.read(200_000)
            return response.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        try:
            payload = json.loads(error.read(20_000))
        except Exception:
            payload = {}
        return error.code, payload
    except Exception as error:
        raise RuntimeError("BREVO_API_" + type(error).__name__.upper()) from None

def main():
    env = edge_env()
    api_key = env.get("BREVO_API_KEY", "")
    sender = env.get("NOTIFICATION_FROM_EMAIL", "")
    if not api_key or not sender:
        raise RuntimeError("BREVO_CONFIG_INCOMPLETE")
    match = re.search(r"@([A-Za-z0-9.-]+)\s*>?\s*$", sender)
    if not match:
        raise RuntimeError("SENDER_DOMAIN_INVALID")
    domain = match.group(1).lower()

    status, current = brevo_request(api_key, "GET", "senders/domains/" + domain)
    print("BREVO_DOMAIN_LOOKUP_HTTP=" + str(status))
    if status != 200:
        raise RuntimeError("BREVO_DOMAIN_LOOKUP_FAILED")

    records = current.get("dns_records") or current.get("dnsRecords") or {}
    normalized = {str(name).lower().replace("_", ""): value
                  for name, value in records.items() if isinstance(value, dict)}
    required = ("brevo_code", "dkim1record", "dkim2record", "dmarcrecord")
    missing = [name for name in required
               if not bool((normalized.get(name) or {}).get("status"))]
    print("BREVO_REQUIRED_DNS_RECORDS_PUBLISHED=" +
          str(len(required) - len(missing)) + "/" + str(len(required)))
    if missing:
        print("BREVO_AUTHENTICATION=SKIPPED_DNS_NOT_READY")
        raise SystemExit(2)

    if current.get("verified") and current.get("authenticated"):
        print("BREVO_AUTHENTICATION=ALREADY_AUTHENTICATED")
    else:
        auth_status, auth_result = brevo_request(
            api_key, "PUT", "senders/domains/" + domain + "/authenticate"
        )
        print("BREVO_AUTHENTICATE_HTTP=" + str(auth_status))
        if auth_status != 200:
            message = str(auth_result.get("message") or auth_result.get("code") or
                          "BREVO_AUTHENTICATION_REJECTED")
            message = re.sub(r"[^A-Za-z0-9 _.-]", "", message)[:140]
            print("BREVO_AUTHENTICATE_RESULT=" + message)
            raise RuntimeError("BREVO_AUTHENTICATION_REJECTED")
        print("BREVO_AUTHENTICATE_RESULT=SUCCESS")

    final_status, final = brevo_request(
        api_key, "GET", "senders/domains/" + domain
    )
    print("BREVO_FINAL_LOOKUP_HTTP=" + str(final_status))
    if final_status != 200:
        raise RuntimeError("BREVO_FINAL_LOOKUP_FAILED")
    print("BREVO_DOMAIN_VERIFIED=" + str(bool(final.get("verified"))).upper())
    print("BREVO_DOMAIN_AUTHENTICATED=" + str(bool(final.get("authenticated"))).upper())
    if not (final.get("verified") and final.get("authenticated")):
        print("BREVO_AUTHENTICATION=WAITING_FOR_PROVIDER")
        raise SystemExit(3)
    print("BREVO_AUTHENTICATION=COMPLETE")

if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as error:
        message = str(error)
        allowed = {
            "LOCAL_CONFIG_READ_FAILED", "BREVO_CONFIG_INCOMPLETE",
            "SENDER_DOMAIN_INVALID", "BREVO_DOMAIN_LOOKUP_FAILED",
            "BREVO_AUTHENTICATION_REJECTED", "BREVO_FINAL_LOOKUP_FAILED",
        }
        if message.startswith("BREVO_API_"):
            safe = message
        else:
            safe = message if message in allowed else "UNEXPECTED_FAILURE"
        print("BREVO_DOMAIN_AUTHENTICATION=FAILED_" + safe, file=sys.stderr)
        raise SystemExit(1)
