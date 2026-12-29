export const COMMON_PROBLEMS = [
  {
    title: "Slow website loading",
    detail: "Pages feel sluggish or spin before appearing, without telling you whether the link, route, or server is responsible."
  },
  {
    title: "DNS resolution delays",
    detail: "Looking up a domain's IP address takes unusually long, delaying every step that follows on a new connection."
  },
  {
    title: "TCP connection delays",
    detail: "Opening the network channel to the server takes extra time due to distance, congestion, or firewall filtering."
  },
  {
    title: "TLS handshake delays",
    detail: "Negotiating encrypted HTTPS security adds latency—or fails outright if a certificate expired or is misconfigured."
  },
  {
    title: "High latency (RTT)",
    detail: "Data takes too long to make a round trip between your machine and the destination server."
  },
  {
    title: "Packet loss",
    detail: "Some packets never arrive and must be retransmitted, sharply degrading speed and responsiveness."
  },
  {
    title: "Unstable connections (Jitter)",
    detail: "Round-trip times swing up and down unpredictably, making live apps and APIs feel erratic."
  },
  {
    title: "Server response delays (TTFB)",
    detail: "The network connects fast, yet the server takes a long time to prepare and send back its very first byte."
  },
  {
    title: "Routing issues",
    detail: "Traffic crosses extra hops, hits congested transit links, or silently stops responding at an intermediate router."
  }
];

export const PIPELINE_STEPS = [
  {
    step: 1,
    key: "input",
    title: "User Input",
    short: "Enter URL or API endpoint",
    description: "You enter a public HTTP or HTTPS website URL or API endpoint (for example, https://example.com) and optionally adjust probe counts (ping probes, max traceroute hops, or remote agent checks).",
    actualStatus: "Live in Investigate tab",
    whatHappens: "The frontend also gathers lightweight browser telemetry (online state, link estimate, and a direct CORS-aware fetch probe) so NED can compare browser vs. backend perspectives."
  },
  {
    step: 2,
    key: "network_health",
    title: "Local & Internet Health",
    short: "Host pre-check",
    description: "Before blaming a remote website, NED checks the backend host's active network interface, default gateway, DNS connectivity, and independent external HTTPS endpoints.",
    actualStatus: "Live (Node 1)",
    whatHappens: "If external connectivity fails, NED marks remote checks as skipped so you never get false target failures caused by your own offline link."
  },
  {
    step: 3,
    key: "validation",
    title: "URL & SSRF Validation",
    short: "Security gate",
    description: "NED parses and validates the URL, enforces HTTP/HTTPS only, rejects embedded credentials, and blocks localhost, private LAN, and cloud metadata IP ranges.",
    actualStatus: "Live (Node 2)",
    whatHappens: "This Server-Side Request Forgery (SSRF) protection ensures NED cannot be misused to scan internal networks."
  },
  {
    step: 4,
    key: "dns",
    title: "DNS Investigation",
    short: "A, AAAA, cold/warm, TTL",
    description: "NED resolves IPv4 (A) and IPv6 (AAAA) records separately, compares an initial lookup against an immediate repeat lookup (cold vs. warm), and inspects CNAME chains and TTL when available.",
    actualStatus: "Live (Node 3)",
    whatHappens: "Before opening sockets, NED re-resolves and pins a verified public IP address to defend against DNS rebinding."
  },
  {
    step: 5,
    key: "network_diagnostics",
    title: "Network Diagnostics",
    short: "Parallel TCP, TLS, HTTP, Ping, Trace",
    description: "Five real probes run in parallel against the verified target IP: direct TCP handshake, TLS negotiation & certificate expiry check, cold/warm HTTP GET with header/CDN analysis, ICMP ping/jitter, and traceroute with hop enrichment.",
    actualStatus: "Live (Branch A — Parallel)",
    whatHappens: "Each probe reports its own SUCCESS, WARNING, FAILED, or SKIPPED status and real execution duration."
  },
  {
    step: 6,
    key: "protocol_diagnostics",
    title: "Protocol Diagnostics",
    short: "HTTP/2 ALPN & HTTP/3 check",
    description: "In parallel with Branch A, NED negotiates HTTP/2 via TLS ALPN (node:http2) and checks HTTP/3 (QUIC) capability alongside any Alt-Svc header advertised by the server.",
    actualStatus: "Live (Branch B — Parallel)",
    whatHappens: "Note: HTTP/3 probing is honestly marked SKIPPED if the host lacks an HTTP/3-capable curl binary—Node.js does not ship a stable built-in QUIC client API."
  },
  {
    step: 7,
    key: "analysis",
    title: "Intelligent Analysis",
    short: "Deterministic evidence rules",
    description: "NED computes non-overlapping request waterfall phases, an explainable 0–100 health score (withheld when evidence is insufficient), bottleneck rankings, statistical baseline anomalies, route changes, and recurring issues.",
    actualStatus: "Live (Node 4)",
    whatHappens: "HTTP 4xx/5xx responses are clearly distinguished from DNS, TCP, or TLS transport failures, and silent traceroute hops are never falsely labeled packet loss."
  },
  {
    step: 8,
    key: "ai",
    title: "AI Explanation",
    short: "Plain-English & technical",
    description: "All sanitized diagnostic evidence—including warnings, skipped checks, cert expiry, hops, and waterfall timings—is passed to the configured AI provider (OpenAI, Gemini, or Ollama) to explain findings and suggest next steps.",
    actualStatus: "Live (LLM optional; deterministic fallback available)",
    whatHappens: "You can also launch the conversational AI Assistant linked to any investigation to ask follow-up questions in Beginner, Technical, or Investigation mode."
  },
  {
    step: 9,
    key: "reports",
    title: "Results & Reports",
    short: "Dashboard, history & export",
    description: "Every run persists in SQLite. You can inspect the interactive waterfall, compare runs side-by-side (with cross-target warnings), track trends, schedule monitoring, and download PDF, JSON, or CSV reports.",
    actualStatus: "Live",
    whatHappens: "Nothing is lost on page refresh, and reports are generated directly from real measured investigation records."
  }
];

export const CONCEPT_CATEGORIES = ["All", "Addressing", "Connections", "HTTP & Web", "Performance", "Routing & Security"];

export const NETWORK_CONCEPTS = [
  {
    id: "dns",
    name: "DNS (Domain Name System)",
    category: "Addressing",
    simple: "The internet's phonebook that translates easy-to-remember website names into numerical IP addresses.",
    analogy: "Like searching a friend's name in your phone contacts to get their phone number before calling.",
    technical: "A hierarchical distributed naming system mapping hostnames to resource records such as A (IPv4), AAAA (IPv6), and CNAME aliases via recursive and authoritative nameservers.",
    whyInNed: "Every new connection stalls until DNS resolves. A slow DNS lookup delays TCP, TLS, and HTTP before a single request byte leaves your device.",
    howNedMeasures: "NED runs separate OS lookups for A and AAAA records, times cold vs. repeat warm lookups, and queries CNAME/TTL details when available.",
    example: "Resolving example.com → 93.184.216.34 in 28 ms (cold) and 3 ms (warm cached lookup)."
  },
  {
    id: "ip",
    name: "IP Address",
    category: "Addressing",
    simple: "A unique numerical label assigned to every device or server on a network so data knows where to go.",
    analogy: "Like a home street address printed on an envelope so the postal service delivers to the right door.",
    technical: "An Internet Protocol identifier—32-bit IPv4 (dotted-quad, e.g. 93.184.216.34) or 128-bit IPv6 (hexadecimal groups)—used for packet addressing and routing.",
    whyInNed: "Knowing the resolved IP confirms which server NED probed, lets NED block private/internal targets, and links traceroute hops to destinations.",
    howNedMeasures: "Collected during DNS Investigation and pinned to all subsequent TCP, TLS, HTTP, ping, and traceroute probes.",
    example: "IPv4: 93.184.216.34 · IPv6: 2606:2800:220:1:248:1893:25c8:1946"
  },
  {
    id: "tcp",
    name: "TCP (Transmission Control Protocol)",
    category: "Connections",
    simple: "A reliable delivery agreement that opens a connection and ensures data arrives complete and in order.",
    analogy: "Like a phone call where both people say 'Hello, can you hear me?' before sharing important instructions.",
    technical: "A connection-oriented Layer 4 transport protocol using a 3-way handshake (SYN, SYN-ACK, ACK), sequence numbers, acknowledgments, flow control, and retransmission on loss.",
    whyInNed: "Slow TCP handshakes indicate distance (high RTT), congestion, or firewall delays; failed TCP indicates blocked ports or unreachable services.",
    howNedMeasures: "Direct net.connect() socket timing to the verified public IP and target port, separate from HTTP processing.",
    example: "Opening port 443 succeeds in 34 ms—meaning the server is reachable over the network."
  },
  {
    id: "tls",
    name: "TLS / SSL",
    category: "Connections",
    simple: "The security layer that encrypts HTTPS traffic and proves you are talking to the genuine website.",
    analogy: "Like putting your letter inside a tamper-proof locked box with an official wax seal verifying the sender.",
    technical: "Transport Layer Security (superseding SSL) authenticates servers via X.509 certificates, negotiates cipher suites, and establishes encrypted session keys (1–2 RTTs for TLS 1.3 vs. 1.2).",
    whyInNed: "Misconfigured, expired, or slow TLS handshakes delay secure connections or block browsers entirely with security errors.",
    howNedMeasures: "Direct tls.connect() with SNI and certificate verification, isolating pure TLS handshake time, protocol version, issuer, and days until expiry.",
    example: "TLSv1.3 handshake completes in 46 ms with a valid certificate expiring in 78 days."
  },
  {
    id: "http",
    name: "HTTP (Hypertext Transfer Protocol)",
    category: "HTTP & Web",
    simple: "The language browsers and APIs use to ask web servers for pages or data and receive responses.",
    analogy: "Like ordering from a menu at a restaurant: you send a clear request (GET /menu) and receive a response (200 OK + food).",
    technical: "A Layer 7 application protocol defining request methods (GET, POST, etc.), headers, bodies, and numeric status codes (2xx success, 3xx redirect, 4xx client error, 5xx server error).",
    whyInNed: "HTTP status codes and response headers explain whether a problem is a redirect, missing path (404), server error (500), or caching behavior.",
    howNedMeasures: "Sends cold and warm HTTP GET requests with non-keepalive timing agents, capturing status, headers, body size, and non-overlapping phase deltas.",
    example: "HTTP 404 Not Found proves DNS, TCP, and TLS succeeded—the network works; the URL path simply wasn't found."
  },
  {
    id: "http2",
    name: "HTTP/2",
    category: "HTTP & Web",
    simple: "A faster version of HTTP that lets browsers send and receive many requests simultaneously over one connection.",
    analogy: "Like a multi-lane highway inside a single tunnel instead of making cars wait in a single-file line.",
    technical: "Binary-framed HTTP version featuring stream multiplexing, HPACK header compression, and ALPN (h2) negotiation over TLS, eliminating HTTP/1.1 head-of-line blocking at the application layer.",
    whyInNed: "Sites missing HTTP/2 often open more parallel TCP/TLS connections and load resource-heavy pages more slowly.",
    howNedMeasures: "Uses Node's built-in node:http2 client with ALPN ['h2', 'http/1.1'] to measure real negotiation and TTFB.",
    example: "Server negotiates ALPN h2 over TLS and returns HTTP 200 in 118 ms."
  },
  {
    id: "http3",
    name: "HTTP/3 (QUIC)",
    category: "HTTP & Web",
    simple: "The newest HTTP version built on UDP (QUIC) to reduce connection setup delays and recover faster on unstable links.",
    analogy: "Like delivering multiple parcels on independent scooters so one delayed scooter doesn't block all the others.",
    technical: "Runs HTTP semantics over QUIC (encrypted UDP transport), combining transport and TLS 1.3 handshakes and preventing TCP-level head-of-line blocking during packet loss.",
    whyInNed: "Shows whether a modern site advertises and supports QUIC/HTTP3—especially helpful for mobile users.",
    howNedMeasures: "Checks the Alt-Svc response header for h3= advertisement. Active QUIC probing runs only if curl compiled with HTTP/3 is available (otherwise honestly marked SKIPPED).",
    example: "Header alt-svc: h3=\":443\"; ma=86400 confirms the server advertises HTTP/3."
  },
  {
    id: "latency",
    name: "Latency",
    category: "Performance",
    simple: "The delay before data begins traveling or arriving across a network—lower latency feels snappier.",
    analogy: "Like the pause between clapping your hands in a canyon and hearing the echo start.",
    technical: "End-to-end one-way or round-trip propagation, transmission, processing, and queueing delay experienced by network packets, typically measured in milliseconds (ms).",
    whyInNed: "High latency compounds across every sequential handshake (DNS + TCP + TLS + HTTP), making apps feel sluggish even on fast internet plans.",
    howNedMeasures: "Measured across DNS, TCP, TLS, TTFB, ICMP ping RTT, and hop-by-hop traceroute timings.",
    example: "A 150 ms cross-continent latency makes a 3-round-trip cold HTTPS connection take ~450 ms before content even downloads."
  },
  {
    id: "rtt",
    name: "RTT (Round-Trip Time)",
    category: "Performance",
    simple: "How long it takes a small signal to travel from your device to a server and come right back.",
    analogy: "Like throwing a ball against a wall and timing from when it leaves your hand until you catch it.",
    technical: "Elapsed time between transmitting a packet/probe and receiving its corresponding reply (min, average, and max across repeated samples).",
    whyInNed: "Provides a clean baseline of pure network path delay separate from web server code execution.",
    howNedMeasures: "Measured via repeated ICMP echo probes (ping), reporting Min / Avg / Max RTT in milliseconds.",
    example: "Ping replies of 22 ms, 24 ms, 23 ms, 25 ms → Avg RTT 23.5 ms."
  },
  {
    id: "jitter",
    name: "Jitter",
    category: "Performance",
    simple: "How much your connection timing bounces up and down from one moment to the next.",
    analogy: "Like a bus that averages 10 minutes per stop—sometimes arriving in 2 minutes, sometimes in 20.",
    technical: "Mean absolute variation between consecutive RTT measurements: avg(|RTT[i] - RTT[i-1]|). Indicates queueing bursts, wireless interference, or unstable routing.",
    whyInNed: "Low average RTT can still feel choppy if jitter is high—especially for video calls, gaming, and real-time dashboards.",
    howNedMeasures: "Calculated deterministically from consecutive actual ping RTT samples; unavailable if fewer than 2 replies arrive.",
    example: "RTTs [18, 20, 19, 21] ms → 1.67 ms jitter (steady). RTTs [15, 72, 19, 88] ms → 59.7 ms jitter (unstable)."
  },
  {
    id: "packet-loss",
    name: "Packet Loss",
    category: "Performance",
    simple: "When pieces of data sent across the network never reach their destination and disappear along the way.",
    analogy: "Like mailing 10 numbered postcards and only 8 arrive—the sender has to rewrite and resend the missing 2.",
    technical: "Percentage of transmitted packets dropped due to congestion, faulty hardware, Wi-Fi interference, or rate limiting. Triggers TCP retransmissions and backoff.",
    whyInNed: "Even 2–5% real packet loss drastically slows TCP throughput and causes unpredictable timeouts.",
    howNedMeasures: "Percentage of unanswered ICMP echo probes during ping. Note: NED distinguishes filtered ICMP (0 replies while TCP/HTTP work!) from confirmed network failure.",
    example: "3 of 4 ping probes answered → 25% ICMP loss (corroborate against TCP/HTTP to check for ICMP rate-limiting)."
  },
  {
    id: "bandwidth",
    name: "Bandwidth",
    category: "Performance",
    simple: "The maximum theoretical data capacity a network link can carry per second.",
    analogy: "Like the number of lanes on a highway—more lanes allow more cars to fit at once.",
    technical: "Peak bit rate supported by a link or channel (measured in Mbps or Gbps), bounded by physical medium, modulation, and plan limits.",
    whyInNed: "Helps distinguish 'how wide the pipe is' (bandwidth) from 'how quickly a request responds' (latency/TTFB). Slow websites often have plenty of bandwidth but high latency or TTFB.",
    howNedMeasures: "NED does NOT run saturating bandwidth speed tests to avoid wasteful traffic; it reports browser navigator.connection.downlinkMbps estimate only when exposed by the browser.",
    example: "A 300 Mbps internet plan can still experience a 2,000 ms slow website if the server's database query is slow."
  },
  {
    id: "throughput",
    name: "Throughput",
    category: "Performance",
    simple: "The actual amount of usable data successfully transferred over a network in a given period.",
    analogy: "Even on an 8-lane highway (bandwidth), traffic jams mean fewer cars actually reach the exit per minute (throughput).",
    technical: "Effective payload delivery rate (bits or bytes per second) achieved after accounting for protocol overhead, packet loss, congestion window limits, and server send rate.",
    whyInNed: "Explains why large downloads can be slow when content transfer time is high relative to payload size.",
    howNedMeasures: "NED measures real responseSizeBytes and contentTransferMs per HTTP request without claiming full-link peak throughput.",
    example: "Downloading 500 KB in 200 ms content transfer reflects an effective payload transfer rate of ~2.5 MB/s (~20 Mbps) for that response."
  },
  {
    id: "ttfb",
    name: "TTFB (Time to First Byte)",
    category: "Performance",
    simple: "How long you wait after asking a server for a page until the very first piece of its answer arrives.",
    analogy: "Like ordering coffee and timing how long until the barista hands you the first cup.",
    technical: "Elapsed time from initiating the HTTP request until the client receives the first byte of the response (including server processing, database calls, upstream APIs, and network transit; on cold sockets raw TTFB also overlaps TCP/TLS setup).",
    whyInNed: "Often the clearest clue pointing toward slow backend code, uncached dynamic rendering, or overloaded origin servers.",
    howNedMeasures: "NED captures both raw TTFB and non-overlapping Server Wait (TTFB minus TCP/TLS) inside the Request Timing Waterfall.",
    example: "DNS 18 ms, TCP 25 ms, TLS 35 ms, Server Wait 920 ms → likely origin/upstream processing delay, not DNS."
  },
  {
    id: "traceroute",
    name: "Traceroute",
    category: "Routing & Security",
    simple: "A diagnostic map showing the step-by-step path of routers your traffic crosses on its way to a website.",
    analogy: "Like package tracking showing every sorting center a parcel stopped at before reaching your door.",
    technical: "Sends probes with incrementing IP TTL values (1, 2, 3...) to elicit ICMP Time Exceeded replies from intermediate routers along the forwarding path.",
    whyInNed: "Reveals where latency jumps sharply or whether the route changed compared to an earlier investigation.",
    howNedMeasures: "Runs native tracert.exe (Windows) or traceroute (Linux/macOS) with reverse DNS and Team Cymru ASN enrichment. Silent (* * *) hops are labeled filtered/unresponsive—never confirmed failures.",
    example: "Hop 1 (router) 2 ms → Hop 2 (* * * filtered) → Hop 5 (ISP transit) 18 ms → Destination 42 ms."
  },
  {
    id: "hops",
    name: "Network Hops",
    category: "Routing & Security",
    simple: "Each individual router or gateway your data passes through between your computer and the destination.",
    analogy: "Like layover airports on a connecting flight from your city to another country.",
    technical: "Layer 3 forwarding devices that decrement a packet's TTL and forward it toward its destination IP based on routing tables.",
    whyInNed: "Comparing hops across runs lets NED detect route changes and highlight sudden latency spikes between two hops.",
    howNedMeasures: "Parsed hop-by-hop from traceroute output, classifying responding, partial-loss, unresponsive/filtered, and destination hops.",
    example: "A hop jumping from 18 ms to 135 ms may indicate crossing an international submarine link."
  },
  {
    id: "cdn",
    name: "CDN (Content Delivery Network)",
    category: "HTTP & Web",
    simple: "A global network of nearby helper servers that store copies of websites so pages load faster for everyone.",
    analogy: "Like having local warehouses across the country instead of shipping every order from one factory.",
    technical: "Geographically distributed edge PoPs (Cloudflare, CloudFront, Fastly, Akamai, Vercel, Netlify, etc.) that terminate TCP/TLS close to users and cache responses according to HTTP caching headers.",
    whyInNed: "A CDN cache HIT can slash TTFB drastically; a MISS or uncached origin response explains higher latency.",
    howNedMeasures: "Conservatively inspects real response headers (CF-Cache-Status, Age, Cache-Control, Via, X-Vercel-Cache, X-Amz-Cf-Id, etc.) without guessing unconfirmed hits.",
    example: "cf-cache-status: HIT and age: 120 confirm Cloudflare served the response directly from edge cache."
  },
  {
    id: "bottleneck",
    name: "Network Bottleneck",
    category: "Performance",
    simple: "The single slowest stage or weak link that holds back the overall speed of a request.",
    analogy: "Like a narrow bridge causing a traffic jam even though the roads before and after it are wide open.",
    technical: "The phase or resource contributing disproportionate latency, errors, or retransmissions relative to configured diagnostic thresholds or historical baselines.",
    whyInNed: "Identifying the primary bottleneck tells you what to investigate first instead of guessing randomly.",
    howNedMeasures: "NED ranks bottlenecks by threshold ratio and failure severity inside the deterministic intelligence engine and highlights the largest waterfall phase.",
    example: "If DNS=15ms, TCP=22ms, TLS=30ms, Server Wait=1,100ms, the primary bottleneck is Server Wait (TTFB)."
  },
  {
    id: "api-endpoint",
    name: "API Endpoint",
    category: "HTTP & Web",
    simple: "A specific URL address where software applications send requests to fetch or exchange data.",
    analogy: "Like a dedicated service window at a bank (one for deposits, one for account info) rather than the lobby door.",
    technical: "An HTTP/HTTPS resource URI (e.g., https://api.example.com/v1/health) returning structured data such as JSON or XML.",
    whyInNed: "Slow API endpoints break mobile apps, dashboards, and checkouts even when static web pages feel fast.",
    howNedMeasures: "You can investigate any public HTTP/HTTPS API URL directly—NED reports status codes, timing phases, TLS, caching headers, and protocol support.",
    example: "https://api.example.com/v1/status returning HTTP 200 JSON in 140 ms."
  },
  {
    id: "ssrf",
    name: "SSRF (Server-Side Request Forgery)",
    category: "Routing & Security",
    simple: "A security attack that tricks a server into connecting to private internal systems it should never touch.",
    analogy: "Like tricking a building receptionist into opening locked staff-only doors on your behalf.",
    technical: "Vulnerability where user-supplied URLs cause a backend to send requests to loopback (127.0.0.1), private LAN ranges (RFC 1918), link-local cloud metadata (169.254.169.254), or internal hostnames.",
    whyInNed: "Because NED accepts URLs and runs live network probes, strict SSRF protection keeps the platform safe for public and team use.",
    howNedMeasures: "ipSafety.js validates URL syntax, blocks private/reserved IPv4 & IPv6 CIDRs, rejects credentials, re-resolves DNS against rebinding, pins verified public IPs, and blocks auto-redirects.",
    example: "Submitting http://127.0.0.1:5000 or http://169.254.169.254 is immediately blocked at Node 2."
  }
];

export const RESULT_INTERPRETATION_GUIDE = [
  {
    topic: "DNS, TCP & TLS Times",
    body: "DNS lookup resolves the hostname, TCP connects to the port, and TLS negotiates HTTPS encryption. Acceptable values depend heavily on geography and network type—a local CDN edge may respond in tens of milliseconds while a distant origin server naturally takes longer."
  },
  {
    topic: "TTFB & Total HTTP Time",
    body: "Compare Server Wait (TTFB minus TCP/TLS) against connection setup times. When connect phases are quick but TTFB dominates the waterfall, server processing, database calls, or uncached rendering are likely contributors—not necessarily your ISP."
  },
  {
    topic: "RTT, Jitter & Packet Loss",
    body: "RTT measures path round-trip latency, jitter shows stability between consecutive samples, and packet loss counts unanswered probes. Remember: many public websites intentionally block ICMP ping, so 0 replies alongside a working HTTP 200 does NOT mean the website is offline."
  },
  {
    topic: "Traceroute Results",
    body: "Routers often drop TTL-exceeded probes (* * *) while happily forwarding real web traffic. Only treat partial hop timeouts or large latency jumps alongside end-to-end symptoms (like slow TCP/TTFB or ping loss) as meaningful clues."
  },
  {
    topic: "HTTP Status Codes (2xx / 3xx / 4xx / 5xx)",
    body: "2xx = success, 3xx = redirect (valid response), 4xx = client/path error (e.g., 404 Not Found), 5xx = server error. Importantly, ANY HTTP status code proves DNS, TCP, and TLS transport succeeded!"
  },
  {
    topic: "Success vs. Warning vs. Skipped vs. Failed",
    body: "SUCCESS means the probe met configured criteria. WARNING highlights non-fatal observations (like filtered ICMP, slow phase, or 4xx). SKIPPED means a probe wasn't applicable or lacked runtime support (e.g., HTTP/3 without curl HTTP/3 support). FAILED indicates a hard failure or error (e.g., DNS failure, TCP refused, TLS expired, or HTTP 5xx)."
  },
  {
    topic: "Root Causes, Confidence & Severity",
    body: "NED distinguishes confirmed observations (e.g., HTTP 404 returned, DNS NXDOMAIN) from possible causes (e.g., elevated TTFB may reflect origin load or upstream API latency). Confidence reflects strength of evidence; severity reflects potential user impact."
  }
];

export const SAMPLE_DEMO = {
  banner: "ILLUSTRATIVE SAMPLE DATA — NOT A REAL INVESTIGATION",
  targetUrl: "https://sample-shop.example/checkout",
  httpStatus: 200,
  healthScore: 68,
  grade: "C",
  totalMs: 1212,
  phases: [
    {
      key: "dns",
      label: "DNS Lookup",
      ms: 24,
      color: "bg-emerald-400",
      status: "SUCCESS",
      explanation: "Fast IP lookup! The browser found the server's address in 24 ms, so DNS is NOT slowing down this checkout page."
    },
    {
      key: "tcp",
      label: "TCP Connect",
      ms: 34,
      color: "bg-sky-400",
      status: "SUCCESS",
      explanation: "Quick 3-way handshake (34 ms). Your network path to the server is healthy and relatively close."
    },
    {
      key: "tls",
      label: "TLS Handshake",
      ms: 48,
      color: "bg-violet-400",
      status: "SUCCESS",
      explanation: "HTTPS encryption setup finished cleanly in 48 ms with a valid TLSv1.3 certificate."
    },
    {
      key: "ttfb",
      label: "Server Wait (TTFB)",
      ms: 1068,
      color: "bg-amber-400",
      status: "WARNING",
      explanation: "Aha! 88% of the total load time happened right here. After connecting quickly, the client waited 1,068 ms for the first byte. Possible causes: slow backend code, uncached checkout API, or database query delays."
    },
    {
      key: "transfer",
      label: "Content Transfer",
      ms: 38,
      color: "bg-rose-400",
      status: "SUCCESS",
      explanation: "Downloading the response body took only 38 ms—so payload size and bandwidth are not the main issue here."
    }
  ]
};
