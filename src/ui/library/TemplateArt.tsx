import type { Template } from "@/catalog/templates";

/** A small drawing of the Pod, with its button when the template has one. Decoration: the card says it all in words. */
export function TemplateArt({ template }: { template: Template }) {
  const button = template.features.includes("dismiss-button");
  return (
    <svg className="lib-art" viewBox="0 0 64 64" width="64" height="64" aria-hidden focusable="false">
      {button && <rect className="lib-art-button" x="27" y="4" width="10" height="7" rx="2.5" />}
      <rect className="lib-art-foot" x="15" y="54" width="10" height="6" rx="2" />
      <rect className="lib-art-foot" x="39" y="54" width="10" height="6" rx="2" />
      <rect className="lib-art-body" x="6" y="9" width="52" height="47" rx="11" />
      <rect className="lib-art-screen" x="13" y="18" width="38" height="24" rx="3" />
      <path className="lib-art-hand" d="M32 23.5V30l4.5 3" />
      <circle className="lib-art-hand" cx="32" cy="30" r="8.5" />
    </svg>
  );
}
