import { BadRequestException } from '@nestjs/common';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';

const TIPOS_PERMITIDOS = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/i;

// Limites para cualquier archivo que suba un usuario (comprobantes, facturas,
// extractos): tamano maximo y solo imagenes o PDF.
export const opcionesSubida: MulterOptions = {
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (TIPOS_PERMITIDOS.test(file.mimetype)) cb(null, true);
    else cb(new BadRequestException('Solo se permiten imágenes o PDF'), false);
  },
};
