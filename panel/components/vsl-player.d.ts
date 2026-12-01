import type { DetailedHTMLProps, HTMLAttributes } from "react";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "vsl-player": DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        video: string;
        config?: string;
        notrack?: string;
        variant?: string;
      };
    }
  }
}
