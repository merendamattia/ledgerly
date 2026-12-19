import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "@/i18n/config";
import { PrivacyModeProvider } from "./privacy-mode";
import { PeriodPerformance } from "./period-performance";

test("privacy mode masks the change percent as well as the amount", () => {
  // On the server the privacy state is unknown, so the provider hides private numbers.
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={getMessages("en")} timeZone="UTC">
      <PrivacyModeProvider>
        <PeriodPerformance pct={12.34} amount={4321} currency="EUR" period="YTD" />
      </PrivacyModeProvider>
    </NextIntlClientProvider>,
  );
  expect(html).not.toContain("12.34");
  expect(html).not.toContain("4,321");
  expect(html.match(/••••••/g)).toHaveLength(2);
});

test("masked returns are announced in Italian without exposing amounts", () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="it" messages={getMessages("it")} timeZone="UTC">
      <PrivacyModeProvider>
        <PeriodPerformance pct={12.34} amount={4321} currency="EUR" period="YTD" />
      </PrivacyModeProvider>
    </NextIntlClientProvider>,
  );
  expect(html).toContain('aria-label="Importo nascosto"');
  expect(html).not.toContain("4.321");
});
