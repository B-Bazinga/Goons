/** The one place to change addresses. */
export const REPO = 'B-Bazinga/Goons'
export const GITHUB = `https://github.com/${REPO}`
/** Always the installer of the newest release. GitHub sends it as a file, so a click starts the download. */
export const SETUP = `${GITHUB}/releases/latest/download/GoonsSetup.exe`
export const SITE = 'https://send-goons.vercel.app'
const X = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z"/></svg>'
const IN = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.450 20.450h-3.560v-5.570c0-1.330-.020-3.040-1.850-3.040-1.850 0-2.140 1.450-2.140 2.940v5.670H9.350V9h3.410v1.560h.050c.480-.900 1.640-1.850 3.370-1.850 3.600 0 4.270 2.370 4.270 5.460v6.280zM5.340 7.430a2.060 2.060 0 1 1 0-4.130 2.060 2.060 0 0 1 0 4.130zM7.120 20.450H3.560V9h3.560v11.450zM22.220 0H1.770C.790 0 0 .770 0 1.730v20.540C0 23.230.790 24 1.770 24h20.450c.980 0 1.780-.770 1.780-1.730V1.730C24 .770 23.200 0 22.220 0z"/></svg>'
export const HUB = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a11.500 11.500 0 0 0-3.640 22.410c.580.110.790-.250.790-.560v-2c-3.200.700-3.880-1.360-3.880-1.360-.520-1.330-1.280-1.690-1.280-1.690-1.050-.710.080-.700.080-.700 1.160.080 1.770 1.190 1.770 1.190 1.030 1.770 2.700 1.260 3.360.960.100-.750.400-1.260.730-1.550-2.560-.290-5.250-1.280-5.250-5.690 0-1.260.450-2.290 1.190-3.090-.120-.290-.520-1.460.110-3.050 0 0 .970-.310 3.170 1.180a11 11 0 0 1 5.770 0c2.200-1.490 3.160-1.180 3.160-1.180.630 1.590.230 2.760.120 3.050.740.800 1.180 1.830 1.180 3.090 0 4.420-2.700 5.390-5.260 5.680.410.360.780 1.060.780 2.140v3.170c0 .310.210.670.800.560A11.500 11.500 0 0 0 12 .5z"/></svg>'
export const SOCIAL: [string, string, string][] = [['GitHub', GITHUB, HUB], ['X', 'https://x.com/NeveChrono', X], ['LinkedIn', 'https://www.linkedin.com/in/r4rover/', IN]]
export const WIN = '<svg width="17" height="17" viewBox="0 0 17 17" fill="currentColor" aria-hidden="true"><path d="M0 0h8v8H0zM9 0h8v8H9zM0 9h8v8H0zM9 9h8v8H9z"/></svg>'
export const download = (cls = '') => `<a class="dl ${cls}" href="${SETUP}">${WIN}Download for Windows</a>`
