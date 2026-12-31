import QRCode from "qrcode";

export const qrCode = (link: string): Promise<string> => QRCode.toDataURL(link, { margin: 2, width: 480, errorCorrectionLevel: "M" });
