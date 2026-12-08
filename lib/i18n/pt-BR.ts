import * as core from "@/lib/i18n/sections/core";
import * as bank from "@/lib/i18n/sections/bank";
import * as classify from "@/lib/i18n/sections/classify";
import * as dashboard from "@/lib/i18n/sections/dashboard";
import * as form from "@/lib/i18n/sections/form";
import * as history from "@/lib/i18n/sections/history";
import * as importer from "@/lib/i18n/sections/importer";
import * as media from "@/lib/i18n/sections/media";
import * as review from "@/lib/i18n/sections/review";
import * as settings from "@/lib/i18n/sections/settings";
import * as shared from "@/lib/i18n/sections/shared";
import * as simulations from "@/lib/i18n/sections/simulations";
import * as solver from "@/lib/i18n/sections/solver";

/** Catálogo em português (pt-BR), com exatamente as mesmas chaves do inglês. */
export const ptBR = {
  ...core.ptBR,
  ...bank.ptBR,
  ...classify.ptBR,
  ...dashboard.ptBR,
  ...form.ptBR,
  ...history.ptBR,
  ...importer.ptBR,
  ...media.ptBR,
  ...review.ptBR,
  ...settings.ptBR,
  ...shared.ptBR,
  ...simulations.ptBR,
  ...solver.ptBR,
};
