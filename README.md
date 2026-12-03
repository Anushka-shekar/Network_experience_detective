# 🔍 Network Experience Detective (NED)
### Find Why an Application Is Slow

NED (Network Experience Detective) is a network diagnostics and performance analysis tool designed to help developers understand why a website or application is slow or unreachable.

Instead of simply reporting whether a website is accessible, NED investigates different stages of the network connection, measures their response times, and presents the results through an interactive dashboard.

The goal is to make network troubleshooting easier by converting technical network measurements into understandable diagnostic insights.

---

## 🚀 Problem Statement

When a website or application loads slowly, identifying the actual cause can be difficult.

The problem may be related to:
- DNS resolution delays.
- Slow TCP connection establishment.
- TLS handshake delays.
- High server response time.
- Network latency.
- Packet loss.
- Network path issues.

Traditional command-line utilities such as `ping`, `traceroute`, and `nslookup` provide individual measurements. Developers often need to run multiple commands and manually interpret the results.

**NED brings these diagnostic checks together in one dashboard to provide a clearer picture of network performance.**

---

## 💡 What Does NED Do?

NED allows users to enter a website URL and perform a network diagnosis.

It collects network measurements, analyzes connectivity, and displays the results in a structured format.

The application helps answer questions such as:

- Is the website reachable?
- Is DNS resolution working?
- How long does establishing a TCP connection take?
- How much time does the TLS handshake require?
- How long does the server take to send its first response?
- Is packet loss occurring?
- Which network hops are responding?
- Where might a performance bottleneck exist?

---

## ✨ Features

### Phase 1 – Foundation
- Interactive network monitoring dashboard.
- URL-based diagnosis interface.
- Backend API integration.
- Dashboard navigation and settings.
- Local diagnosis history.

### Phase 2 – Network Diagnostics

**1. DNS Resolution Analysis**
- Measures hostname resolution duration.
- Identifies DNS resolution failures.
- Retrieves resolved IP addresses.
- Handles invalid and unresolvable domains.

**2. TCP Connection Analysis**
- Measures TCP connection establishment time.
- Identifies connection failures.

**3. TLS Handshake Analysis**
- Measures TLS handshake duration.
- Displays TLS protocol information where available.

**4. HTTP/HTTPS Performance Monitoring**
- Sends an actual HTTP GET request.
- Measures HTTP response status.
- Calculates Time to First Byte (TTFB).
- Measures total request duration.

**5. Network Health Pre-check**
- Displays local network interfaces.
- Identifies the default gateway.
- Checks internet connectivity.
- Checks DNS connectivity.

**6. Ping and Packet Loss Analysis**
- Measures minimum, average and maximum RTT.
- Calculates packet loss percentage.
- Displays successful and failed probes.

**7. Traceroute Analysis**
- Identifies network hops between the source and destination.
- Displays responding hop IP addresses.
- Measures hop response times.
- Identifies timed-out probes.

**8. Root Cause Summary**
- Uses diagnostic evidence to identify possible connectivity problems.
- Displays the detected issue.
- Provides supporting evidence.
- Suggests possible next troubleshooting steps.

**9. Network Timing Visualization**
- Displays measured network timings through a chart.
- Visualizes DNS, TCP, TLS, TTFB and total request duration.
- Helps users understand the different stages of a connection.

**10. Diagnosis History**
- Maintains a local history of previous diagnoses.
- Allows users to revisit previous diagnostic results.

---

## ⚙️ How Does It Work?

NED follows a structured diagnostic workflow.

1. **User Input:** The user enters a website URL.
2. **URL Validation:** The backend validates the target and rejects localhost, private and reserved addresses.
3. **DNS Resolution:** The hostname is resolved and the lookup