declare module "lucide-react/dist/esm/icons/*.mjs" {
  import type { ForwardRefExoticComponent, RefAttributes, SVGProps } from "react"

  interface LucideProps extends Omit<SVGProps<SVGSVGElement>, "ref"> {
    readonly size?: string | number
    readonly absoluteStrokeWidth?: boolean
  }

  const Icon: ForwardRefExoticComponent<LucideProps & RefAttributes<SVGSVGElement>>
  export default Icon
}
