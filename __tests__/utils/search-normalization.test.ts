import { describe, expect, it } from "vitest";
import {
  matchesSearchText,
  normalizeSearchText,
} from "#/utils/search-normalization";

describe("normalizeSearchText", () => {
  it("strips Arabic diacritics and tatweel", () => {
    expect(normalizeSearchText("الـتَّقَارِير")).toBe("التقارير");
  });

  it("folds alef, yeh, waw and teh-marbuta variants", () => {
    expect(normalizeSearchText("أحمد")).toBe(normalizeSearchText("احمد"));
    expect(normalizeSearchText("إدارة")).toBe(normalizeSearchText("اداره"));
    expect(normalizeSearchText("آية")).toBe(normalizeSearchText("ايه"));
    expect(normalizeSearchText("مصطفى")).toBe(normalizeSearchText("مصطفي"));
    expect(normalizeSearchText("مؤسسة")).toBe(normalizeSearchText("موسسه"));
  });

  it("normalizes Arabic presentation forms and ligatures", () => {
    expect(normalizeSearchText("ﻣﺤﻤﺪ")).toBe(normalizeSearchText("محمد"));
    expect(normalizeSearchText("ﷲ")).toBe(normalizeSearchText("الله"));
  });

  it("folds Persian and Urdu keyboard variants", () => {
    expect(normalizeSearchText("کتاب")).toBe(normalizeSearchText("كتاب"));
    expect(normalizeSearchText("دنیا")).toBe(normalizeSearchText("دنيا"));
  });

  it("ignores zero-width joiners and bidi controls", () => {
    expect(normalizeSearchText("می\u200Cخواهم")).toBe(
      normalizeSearchText("میخواهم"),
    );
    expect(normalizeSearchText("\u202Bمحمد\u202C")).toBe("محمد");
  });

  it("treats Arabic punctuation as a term separator", () => {
    expect(normalizeSearchText("تقرير، جديد؟")).toBe("تقرير جديد");
    expect(matchesSearchText("تقرير جديد", "تقرير، جديد؟")).toBe(true);
  });

  it("converts Arabic-Indic digits to ASCII", () => {
    expect(normalizeSearchText("الإصدار ١٢٣")).toBe("الاصدار 123");
    expect(normalizeSearchText("۱۲۳")).toBe("123");
  });

  it("lowercases Latin text and collapses whitespace", () => {
    expect(normalizeSearchText("  Hello   World  ")).toBe("hello world");
  });

  it("returns an empty string for empty input", () => {
    expect(normalizeSearchText("")).toBe("");
  });
});

describe("matchesSearchText", () => {
  it("matches an empty query against anything", () => {
    expect(matchesSearchText("anything", "")).toBe(true);
    expect(matchesSearchText("anything", "   ")).toBe(true);
  });

  it("matches across orthographic variants in the haystack", () => {
    expect(matchesSearchText("إنشاء التقارير", "انشاء")).toBe(true);
    expect(matchesSearchText("الاصدار 123", "الإصدار ١٢٣")).toBe(true);
    expect(matchesSearchText("ﻣﺤﻤﺪ", "محمد")).toBe(true);
    expect(matchesSearchText("کتاب", "كتاب")).toBe(true);
  });

  it("requires every query term to match somewhere", () => {
    const haystack = ["generate a report", "إنشاء التقارير"];
    expect(matchesSearchText(haystack, "تقارير generate")).toBe(true);
    expect(matchesSearchText(haystack, "تقارير missing")).toBe(false);
  });

  it("does not match unrelated text", () => {
    expect(matchesSearchText("السلام عليكم", "وداعا")).toBe(false);
  });
});
