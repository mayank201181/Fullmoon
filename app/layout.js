import "./globals.css";

export const metadata = {
  title: "Full Moon vs. the Markets — a 50-year study",
  description:
    "Does the full moon move the S&P 500, the dollar, or bond yields? A rigorous 50-year statistical test of the lunar-cycle effect, including a trend-reversal hypothesis.",
  openGraph: {
    title: "Full Moon vs. the Markets — a 50-year study",
    description:
      "Rigorous 50-year test of whether the full moon moves the S&P 500, the US dollar and 10-year yields.",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
