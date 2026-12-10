import type { Metadata } from "next";
import "@aulentis/ui/globals.css";
export const metadata:Metadata={title:"AULENTIS | Volantius",description:"Demostración de automatización institucional"};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="es-MX"><body>{children}</body></html>;}
