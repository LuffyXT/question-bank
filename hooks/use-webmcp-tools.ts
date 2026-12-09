"use client";

import { useEffect } from "react";

type RegisteredTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; untrustedContentHint?: boolean };
  execute(input: unknown): unknown | Promise<unknown>;
};

type ModelContext = {
  registerTool(tool: RegisteredTool, options?: { signal?: AbortSignal }): void | Promise<void>;
};

export function useWebMcpTools() {
  useEffect(() => {
    const context = (document as Document & { modelContext?: ModelContext }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const register = (tool: RegisteredTool) => {
      void Promise.resolve(context.registerTool(tool, { signal: lifecycle.signal })).catch(
        (error) => console.error("webmcp_registration_failed", tool.name, error),
      );
    };

    register({
      name: "get_study_summary",
      title: "Consultar resumo de estudo",
      description:
        "Consulta totais de questões, tentativas, acertos, domínio seguro e itens que precisam de revisão.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, untrustedContentHint: false },
      async execute() {
        const response = await fetch("/api/dashboard", { cache: "no-store" });
        const payload = await response.json() as { error?: string };
        if (!response.ok) throw new Error(payload.error || "Resumo indisponível");
        return payload;
      },
    });

    register({
      name: "find_questions",
      title: "Pesquisar banco de questões",
      description:
        "Pesquisa questões já cadastradas por texto e, opcionalmente, disciplina, status ou origem.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string" },
          disciplineId: { type: "integer", minimum: 1 },
          status: { type: "string" },
          sourceType: { type: "string" },
        },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      async execute(input) {
        const value = input as Record<string, unknown>;
        const params = new URLSearchParams({ limit: "100" });
        if (typeof value.query === "string") params.set("q", value.query);
        if (typeof value.disciplineId === "number") params.set("disciplineId", String(value.disciplineId));
        if (typeof value.status === "string") params.set("status", value.status);
        if (typeof value.sourceType === "string") params.set("sourceType", value.sourceType);
        const response = await fetch(`/api/questions?${params}`, { cache: "no-store" });
        const payload = await response.json() as { questions: unknown[]; error?: string };
        if (!response.ok) throw new Error(payload.error || "Pesquisa indisponível");
        return { count: payload.questions.length, questions: payload.questions };
      },
    });

    register({
      name: "open_question_session",
      title: "Abrir sessão de questões",
      description:
        "Abre a configuração de uma sessão de resolução, opcionalmente focada em questões para revisão.",
      inputSchema: {
        type: "object",
        properties: { reviewOnly: { type: "boolean" } },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute(input) {
        const value = input as { reviewOnly?: boolean };
        window.location.assign(value.reviewOnly ? "/practice?review=1" : "/practice");
        return { opened: true, reviewOnly: Boolean(value.reviewOnly) };
      },
    });

    return () => lifecycle.abort();
  }, []);
}
