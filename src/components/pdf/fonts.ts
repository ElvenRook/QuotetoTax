import { Font } from "@react-pdf/renderer";
import path from "path";

// Register Barlow font family for PDF generation
// Gov.uk primary typeface - TTF files from public/fonts/
Font.register({
  family: "Barlow",
  fonts: [
    { src: path.resolve(process.cwd(), "public/fonts/Barlow-Regular.ttf"), fontWeight: 400 },
    { src: path.resolve(process.cwd(), "public/fonts/Barlow-Regular.ttf"), fontWeight: 400, fontStyle: "italic" },
    { src: path.resolve(process.cwd(), "public/fonts/Barlow-Bold.ttf"), fontWeight: 700 },
  ],
});

export const FONT_FAMILY = "Barlow";
