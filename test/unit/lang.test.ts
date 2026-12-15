import { describe, expect, it } from "vitest";
import { detectLanguage, resolveLanguage } from "../../src/capture/lang.js";

const RO =
  "Bun venit la cabinetul nostru de psihologie din Augsburg. Oferim consiliere pentru adulți și cupluri care trăiesc în diaspora. Este normal să te simți copleșit uneori, iar terapia poate fi un spațiu sigur în care să vorbești despre ce simți. Programările se fac online sau telefonic, iar prima discuție este gratuită.";
const DE =
  "Willkommen in unserer Praxis für Psychotherapie in Augsburg. Wir bieten Beratung für Erwachsene und Paare an, die sich in einer schwierigen Lebensphase befinden. Es ist normal, sich manchmal überfordert zu fühlen, und die Therapie kann ein sicherer Raum sein, in dem Sie über Ihre Gefühle sprechen. Termine sind online oder telefonisch möglich.";
const EN =
  "Welcome to our practice in Augsburg. We offer counselling for adults and couples who are going through a difficult time. It is normal to feel overwhelmed sometimes, and therapy can be a safe space where you can talk about what you feel. You can book an appointment online or by phone, and the first call is free of charge for you.";
const FR =
  "Bienvenue dans notre cabinet de psychologie. Nous proposons des consultations pour les adultes et les couples qui traversent une période difficile. Il est normal de se sentir dépassé parfois, et la thérapie peut être un espace sûr dans lequel vous pouvez parler de ce que vous ressentez. Les rendez-vous sont possibles en ligne ou par téléphone avec nous.";

describe("language detection", () => {
  it("recognises the content language", () => {
    expect(detectLanguage(RO)?.lang).toBe("ro");
    expect(detectLanguage(DE)?.lang).toBe("de");
    expect(detectLanguage(EN)?.lang).toBe("en");
    expect(detectLanguage(FR)?.lang).toBe("fr");
  });
  it("returns null for too little text", () => {
    expect(detectLanguage("Kontakt Impressum")).toBeNull();
  });
  it("corrects a wrong WordPress default and keeps a correct declaration", () => {
    const fixed = resolveLanguage("en-US", RO);
    expect(fixed.lang).toBe("ro");
    expect(fixed.note).toMatch(/en-US/);
    expect(resolveLanguage("de-DE", DE)).toEqual({ lang: "de-DE" });
    expect(resolveLanguage("ro-RO", "short")).toEqual({ lang: "ro-RO" });
  });
});
