"""The /pricing/ page: what each plan costs, when free is enough, what BAP doesn't do, and the comparison chart.

Prices, allowances and counts come from site_stats() like the rest of the site. The chart lives in data/compare.json.
build_site.py passes itself in, so this file shares its helpers without importing it back.
"""
import json
from datetime import date

# Monthly amounts during Pro's 7-day trial. Kept in included_left() in the BAP database, not in site_stats(): keep in sync.
TRIAL = {"skiptrace": 100, "national_lead": 25, "ai_analysis": 3}

CSS = """
.plans{grid-template-columns:repeat(auto-fit,minmax(250px,1fr))} .plan .amt{font-size:1.9rem;font-weight:800;line-height:1.1;margin:2px 0 4px;color:var(--fg)} .plan .amt small{font-size:.95rem;font-weight:500;color:var(--muted)}
.plan.pop{border:2px solid var(--accent)} .plan ul{margin:12px 0 0;padding-left:18px} .plan li{margin:3px 0}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.cmp{width:100%;border-collapse:separate;border-spacing:0;margin-top:18px;border:1px solid var(--line);border-radius:14px;background:var(--bg)}
.cmp th,.cmp td{padding:13px 10px;border-top:1px solid var(--line);vertical-align:top;text-align:center} .cmp thead th{border-top:0;font-size:1rem}
.cmp th[scope=row]{text-align:left;font-weight:600;padding-left:16px;width:30%} .cmp .us{background:var(--soft)} .cmp thead .us{color:var(--accent);border-top-left-radius:14px}
.cmp thead td{border-top:0} .cmp svg{display:block;margin:0 auto 4px;width:24px;height:24px;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.cmp .yes svg{stroke:var(--ok)} .cmp .no svg{stroke:var(--err)} .cmp .part svg{stroke:var(--muted)} .cmp .n{display:block;font-size:.86rem;line-height:1.35;color:var(--muted)} .cmp .us .n{color:var(--fg);font-weight:600}
@media (max-width:760px){.cmp,.cmp thead,.cmp tbody{display:block}.cmp tr{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}.cmp thead td{display:none}.cmp thead th{font-size:.76rem;padding:10px 2px;overflow-wrap:normal}
.cmp th[scope=row]{grid-column:1/-1;width:auto;padding:13px 12px 2px}.cmp td{border-top:0;padding:8px 4px 13px}.cmp tbody .us{background:transparent}.cmp .n{font-size:.76rem}}
@media (max-width:440px){.cmp thead th{font-size:.68rem;letter-spacing:-.01em}} @media (max-width:350px){.cmp thead th{font-size:.58rem}}
.extras{width:100%;border-collapse:collapse;margin-top:14px;max-width:640px} .extras th,.extras td{padding:9px 8px;border-bottom:1px solid var(--line);text-align:left} .extras td+td,.extras th+th{text-align:right;white-space:nowrap}
.fit{display:grid;gap:10px;margin-top:14px;max-width:760px} .fit p{margin:0}
"""

ICON = {"yes": ('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 13 5 5L20 6"/></svg>', "Yes"),
        "no": ('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>', "No"),
        "part": ('<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>', "Partly")}

FREE_BTN = '<a class="btn" href="/leads/#find" data-ev="find_county">See free leads in my county</a>'
FREE_LINE = '<p class="small" style="margin:10px 0 0">Free plan. No card. Unlock 10 leads a month.</p>'


def build(site, stats, v):
    esc, money, price = site.esc, site.money, site.price
    plans = {p["key"]: p for p in stats["plans"]}
    svc = {s["key"]: s for s in stats["services"]}
    paid = sorted(stats["plans"], key=lambda p: p["monthly"])
    starter, pro = plans["starter"], plans["pro"]
    multi = [p for p in paid if p["seats"] > 1]
    mails = [p["mail_pieces"] for p in paid]
    code_states = len({c["state"] for c in stats["counties"] if c.get("code_violation", 0) > 0})
    code_counties = sum(c.get("code_violation", 0) > 0 for c in stats["counties"])
    v = {**v, "starter_price": f"{money(starter['monthly'])} a month", "code_states": str(code_states), "code_counties": str(code_counties),
         "mail_min": str(min(mails)), "mail_max": str(max(mails))}

    # ---- plan cards
    cards = ['<div class="card plan"><h3>Free</h3><p class="amt">$0</p><p>For learning, or for checking what BAP has in your county.</p>'
             '<ul><li>Browse BAP\'s leads on the list and the map</li><li>Unlock the owner and exact address on 10 leads a month</li>'
             '<li>Pay as you go for anything else</li><li>No card</li></ul></div>']
    who = {"starter": "For when 10 leads a month isn't enough.", "pro": "For working leads every week.",
           "team": "For a small team sharing one account.", "scale": "The Team plan with more mail."}
    for p in paid:
        items = ["Unlimited BAP leads*" + (f" for {p['seats']} users" if p["seats"] > 1 else ""),
                 f"{p['skiptrace']:,} skip traces a month", f"{p['national_lead']:,} extra nationwide leads a month",
                 f"{p['mail_pieces']:,} postcards or letters a month, sent for you",
                 f"{p['ai_analysis']} AI deal checks a month" if p["ai_analysis"] else f"AI deal checks at {money(svc['ai_analysis']['price_member'])} each",
                 "Contracts with e-signing, and a pipeline"]
        if p["mail_discount"]:
            items.append(f"{round(p['mail_discount'] * 100)}% off extra mail")
        yearly = f'<small> or {money(p["yearly"]) if p["yearly"] < 1000 else "$" + format(int(p["yearly"]), ",")} a year</small>'
        tag = '<span class="tag early">Most popular</span>' if p["key"] == "pro" else ""
        trial = "<li>7 days free first</li>" if p["key"] == "pro" else ""
        cards.append(f'<div class="card plan{" pop" if p["key"] == "pro" else ""}"><h3>{esc(p["name"])} {tag}</h3>'
                     f'<p class="amt">{money(p["monthly"])}<small> a month</small></p><p>{yearly.replace("<small> or", "<small>Or")}</p>'
                     f'<p>{who.get(p["key"], "")}</p><ul>{trial}{"".join(f"<li>{esc(i)}</li>" for i in items)}</ul></div>')

    # ---- chart (a row whose BAP claim stops being true is dropped, never shown wrong)
    cmp = json.loads((site.ROOT / "data" / "compare.json").read_text(encoding="utf-8"))
    true_now = {"price": starter["monthly"] < 50, "code": code_states >= 10, "mail": min(mails) > 0}
    rows = [r for r in cmp["rows"] if true_now.get(r["id"], True)]
    head = "".join(f'<th scope="col"{" class=us" if i == 0 else ""}>{esc(t)}</th>' for i, t in enumerate(cmp["tools"]))
    body = ""
    for r in rows:
        tds = ""
        for i, (mark, note) in enumerate(r["cells"]):
            svg, word = ICON[mark]
            tds += f'<td class="{mark}{" us" if i == 0 else ""}">{svg}<span class="vh">{word}: </span><span class="n">{esc(site.fill(note, v))}</span></td>'
        body += f'<tr><th scope="row">{esc(r["label"])}</th>{tds}</tr>'
    checked = date.fromisoformat(cmp["checked"])
    checked_txt = f"{checked:%B} {checked.day}, {checked.year}"
    notes = "".join(f"<li>{esc(n)}</li>" for n in cmp["notes"])
    sources = "".join(f'<li><a href="{esc(u)}" target="_blank" rel="noopener nofollow">{esc(n)}</a></li>' for n, u in cmp["sources"])

    extras = "".join(f'<tr><td>{esc(n)}</td><td>{price(svc[k]["price_member"])}</td><td>{price(svc[k]["price_nonmember"])}</td></tr>'
                     for k, n in [("skiptrace", "Skip trace, when it finds someone"), ("national_lead", "Extra nationwide lead"),
                                  ("ai_analysis", "AI deal check"), ("valuation", "Value and rent estimate"),
                                  ("mail_postcard_4x6", "4x6 postcard, printed and mailed")])

    faq = [
        ("What happens when I run out?", "You aren't locked out. You buy credits and keep going at the prices above, and your monthly amounts reset on the 1st."),
        ("How does the Pro trial work?", f"You get 7 days free, then {money(pro['monthly'])} a month until you cancel. The trial comes with smaller amounts than a paid month: "
         f"{TRIAL['skiptrace']} skip traces, {TRIAL['national_lead']} nationwide leads and {TRIAL['ai_analysis']} AI deal checks. Included mail starts with your first paid month. Cancel before it ends and you pay nothing."),
        ("Can I cancel by myself?", "Yes, online, in the app under Services, then Manage billing. You keep your plan until the period you paid for ends."),
        ("Can I get my money back?", "Yes, a full refund if you ask within 7 days of your first charge. After that, months and years already paid aren't refunded."),
        ("Do plans renew?", "Yes. Monthly and yearly plans renew by themselves until you cancel."),
    ]
    faq_html = "".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in faq)
    bc_ld, bc_html = site.crumbs([("Home", "/"), ("Pricing", "/pricing/")])
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in faq]}
    seats = multi[0]["seats"] if multi else 3
    team_txt = " or ".join(money(p["monthly"]) for p in multi)

    html = f'''<style>{CSS}</style>
<div class="wrap hero">{bc_html}<h1>What BAP costs, and when free is enough</h1>
<p>BAP is free, {money(starter["monthly"])} or {money(pro["monthly"])} a month for one person, and {team_txt} for a team of {seats}. Start free. If your 10 leads run out in a week, you'll know you need more.</p>
<div class="row">{FREE_BTN}<a class="btn ghost" href="#compare">Compare with PropStream</a></div>{FREE_LINE}</div>
<section class="soft" id="plans"><div class="wrap"><h2>Plans</h2><div class="grid plans">{"".join(cards)}</div>
<p class="small" style="margin-top:14px">*No monthly cap on the leads BAP collects itself. Each user can open up to 300 new leads a day. Every plan starts with a free account, and you upgrade in the app under Services.</p></div></section>
<section id="enough"><div class="wrap"><h2>When is free enough?</h2><div class="fit">
<p><b>Stay on Free</b> if you're still learning, or you call a few owners a month. Ten leads is plenty for that.</p>
<p><b>Move to Starter</b> when your 10 leads run out before the month does.</p>
<p><b>Move to Pro</b> when you work leads every week and want the AI to check repairs and a top offer first.</p>
<p><b>Pick Team or Scale</b> when up to {seats} of you work the same leads.</p></div></div></section>
<section class="soft" id="compare"><div class="wrap"><h2>BAP next to PropStream, DealMachine and BatchLeads</h2>
<p class="small">BAP made this chart, so check our work. Each mark was read on that company's own site on {checked_txt}.</p>
<table class="cmp"><caption class="vh">What BAP, PropStream, DealMachine and BatchLeads offer</caption><thead><tr><td></td>{head}</tr></thead><tbody>{body}</tbody></table>
<ul class="small" style="padding-left:18px">{notes}</ul>
<details><summary>Where we checked</summary><ul class="small">{sources}</ul></details>
<p class="small">PropStream, DealMachine and BatchLeads are trademarks of their owners, who aren't connected with BAP and don't endorse this page. Prices and features change, so check their sites before you buy.</p></div></section>
<section id="better-fit"><div class="wrap"><h2>When another tool fits you better</h2><div class="prose"><ul>
<li><b>You need thousands of phone numbers a month.</b> DealMachine and BatchLeads start at 10,000 records a month, and PropStream Pro goes higher. BAP includes {starter["skiptrace"]} to {max(p["skiptrace"] for p in paid)}.</li>
<li><b>You want every property in the country in one search.</b> PropStream lists over 160 million. BAP tracks {v["properties_fmt"]} properties in {v["counties"]} counties.</li>
<li><b>You want homes listed by agents in the same tool.</b> PropStream and BatchLeads include MLS listings.</li></ul></div></div></section>
<section class="soft" id="not"><div class="wrap"><h2>What BAP doesn't do</h2><div class="prose"><ul>
<li>It doesn't find or close a deal for you. A lead is a reason to call, not a seller who said yes.</li>
<li>It doesn't cover every county, and each county publishes different records. See what's there before you pay.</li>
<li>It can't find a phone number for every owner. When a skip trace finds nobody, you aren't charged.</li>
<li>Its value estimates aren't appraisals, and its contracts aren't legal advice. Have an attorney read yours.</li>
<li>It isn't in the App Store or Google Play. You open it in your phone's browser and add it to your home screen.</li></ul></div></div></section>
<section id="extras"><div class="wrap"><h2>If you need more than your plan</h2>
<table class="extras"><thead><tr><th scope="col">Each one costs</th><th scope="col">Paid plan</th><th scope="col">Free plan</th></tr></thead><tbody>{extras}</tbody></table>
<p class="small">You buy credits first and they're used as you go, so extras never show up on a later bill.</p></div></section>
<section class="soft" id="questions"><div class="wrap"><h2>Questions</h2>{faq_html}
<p class="small">See the <a href="{site.APP}/refunds/">refund policy</a> and <a href="{site.APP}/terms/">terms</a>.</p></div></section>
<section><div class="wrap"><h2>See your county first</h2><p>Look at what BAP has near you before you spend anything.</p><div class="row">{FREE_BTN}</div>{FREE_LINE}</div></section>'''
    return site.page(f"BAP pricing: free, {money(starter['monthly'])} or {money(pro['monthly'])} a month, next to PropStream",
                     f"What each BAP plan costs, when the free plan is enough, what BAP doesn't do, and a chart next to PropStream, DealMachine and BatchLeads.",
                     "/pricing/", html, [bc_ld, faq_ld])
