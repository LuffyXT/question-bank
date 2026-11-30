// Keep presentation decisions separate from the stored text: content is sent verbatim.
export function prepareBaseTextEdit(
  original: {id:number;title:string|null;content:string;questionCount:number},
  draft: {title:string;content:string},
) {
  const title=draft.title.trim();
  const titleChanged=title!==(original.title||"");
  const contentChanged=draft.content!==original.content;
  return {
    contentChanged,
    questionCount:original.questionCount,
    payload:{id:original.id,...(titleChanged?{title}:{}),...(contentChanged?{content:draft.content}:{})},
    hasChanges:titleChanged||contentChanged,
  };
}
