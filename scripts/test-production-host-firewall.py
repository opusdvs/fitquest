#!/usr/bin/env python3
"""Exercise the recorded firewall script with isolated command doubles, never host rules."""
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HOST = ROOT / "deploy/production/host"
MOCK = r'''#!/usr/bin/env python3
import json, sys
from pathlib import Path
name = Path(sys.argv[0]).name
state = Path(__file__).with_name(name.split("-restore")[0] + ".json")
chains = json.loads(state.read_text())
args = [arg for arg in sys.argv[1:] if arg not in ("-w", "--noflush")]
if name.endswith("-restore"):
    for line in sys.stdin:
        words = line.strip().split()
        if not words:
            continue
        if words[0] == "-F":
            chains[words[1]] = []
        elif words[0] == "-A":
            chains[words[1]].append(" ".join(words[2:]))
else:
    op, chain, *rest = args
    if op == "-S":
        if chain not in chains:
            sys.exit(1)
        print("\n".join("-A " + chain + " " + rule for rule in chains[chain]))
    elif op == "-N":
        chains[chain] = []
    elif op == "-I":
        chains[chain].insert(int(rest[0]) - 1, " ".join(rest[1:]))
    elif op == "-D":
        del chains[chain][int(rest[0]) - 1]
    else:
        sys.exit("unexpected command")
state.write_text(json.dumps(chains))
'''

COMMON = [
    "-m conntrack --ctstate ESTABLISHED,RELATED -j RETURN",
]
IPV4 = [
    "-i eth0 -p tcp -m conntrack --ctstate DNAT --ctorigdst 195.133.40.202 --ctorigdstport 80 -j RETURN",
    "-i eth0 -s 72.56.118.96/32 -p tcp -m conntrack --ctstate DNAT --ctorigdst 195.133.40.202 --ctorigdstport 443 -j RETURN",
]
TAIL = ["-i eth0 -j DROP", "-i eth1 -j DROP", "-j RETURN"]

subprocess.run(["bash", "-n", HOST / "fitquest-docker-firewall"], check=True)
subprocess.run(["sh", "-n", HOST / "ufw-after.init"], check=True)
assert json.loads((HOST / "daemon.json").read_text()) == {
    "firewall-backend": "iptables", "iptables": True, "ip6tables": True,
}
unit = (HOST / "10-fitquest-firewall.conf").read_text()
assert "Requires=ufw.service" in unit and "After=ufw.service" in unit
for field in ("ExecStartPre", "ExecStartPost"):
    assert f"{field}=/usr/local/sbin/fitquest-docker-firewall" in unit

with tempfile.TemporaryDirectory() as directory:
    work = Path(directory)
    source = (HOST / "fitquest-docker-firewall").read_text()
    source = source.replace("/usr/sbin/", str(work) + "/")
    source = source.replace("/run/lock/fitquest-docker-firewall.lock", str(work / "test.lock"))
    script = work / "firewall"
    script.write_text(source)
    for family in ("iptables", "ip6tables"):
        for name in (family, family + "-restore"):
            command = work / name
            command.write_text(MOCK)
            command.chmod(0o700)
        initial = {"FORWARD": ["-j EXISTING", "-j DOCKER-USER", "-j DOCKER-USER"]}
        if family == "iptables":
            initial["DOCKER-USER"] = ["-j RETURN", "-j FITQUEST-INGRESS", "-j FITQUEST-INGRESS"]
        (work / (family + ".json")).write_text(json.dumps(initial))
    for attempt in range(2):
        subprocess.run(["bash", script], check=True)
        for family, extra in (("iptables", IPV4), ("ip6tables", [])):
            chains = json.loads((work / (family + ".json")).read_text())
            assert chains["FORWARD"] == ["-j DOCKER-USER", "-j EXISTING"], chains
            expected_user = ["-j FITQUEST-INGRESS"]
            if family == "iptables":
                expected_user.append("-j RETURN")
            assert chains["DOCKER-USER"] == expected_user, chains
            assert chains["FITQUEST-INGRESS"] == COMMON + extra + TAIL, chains
    print("Production host firewall: IPv4/IPv6 policy, jump ordering and idempotence verified in isolation")
