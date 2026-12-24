import { DOMParser as XmlDOMParser } from "@xmldom/xmldom";

// AWS SDK's browser XML parser expects DOMParser, which Cloudflare Workers do not provide.
// Install the compatible parser before any S3 SDK modules are evaluated.
(globalThis as unknown as { DOMParser: typeof XmlDOMParser }).DOMParser = XmlDOMParser;
