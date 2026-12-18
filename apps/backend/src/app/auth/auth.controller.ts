import { BadRequestException, Body, Controller, Post } from '@nestjs/common';
import type {
  CambiarPasswordDto,
  CompletarRegistroDto,
  CredencialesDto,
  OlvidePasswordDto,
  RefrescarSesionDto,
  RestablecerPasswordDto,
} from '@finanzas-ia/shared-types';
import { Throttle } from '@nestjs/throttler';
import { UsuarioActual } from './usuario-actual.decorator';
import type { RequestUsuario } from './auth.guard';
import { Public } from './public.decorator';
import { AuthService } from './auth.service';

// Intentos de login/registro/recuperacion: tope bajo contra fuerza bruta.
@Throttle({ default: { limit: 15, ttl: 60_000 } })
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('signup')
  signup(@Body() dto: CredencialesDto) {
    if (!dto.email || !dto.password) {
      throw new BadRequestException('email y password son requeridos');
    }
    return this.auth.signup(dto.email, dto.password);
  }

  @Public()
  @Post('login')
  login(@Body() dto: CredencialesDto) {
    if (!dto.email || !dto.password) {
      throw new BadRequestException('email y password son requeridos');
    }
    return this.auth.login(dto.email, dto.password);
  }

  @Public()
  @Post('refrescar')
  refrescar(@Body() dto: RefrescarSesionDto) {
    if (!dto.refreshToken) {
      throw new BadRequestException('refreshToken es requerido');
    }
    return this.auth.refrescar(dto.refreshToken);
  }

  @Public()
  @Post('logout')
  async logout(@Body() dto: { accessToken?: string }) {
    await this.auth.logout(dto.accessToken);
  }

  // Siempre responde igual, exista o no el correo: evita que alguien
  // use este endpoint para averiguar que correos estan registrados.
  @Public()
  @Post('olvide-password')
  async olvidePassword(@Body() dto: OlvidePasswordDto) {
    if (!dto.email) {
      throw new BadRequestException('email es requerido');
    }
    await this.auth.olvidePassword(dto.email);
  }

  @Public()
  @Post('restablecer-password')
  restablecerPassword(@Body() dto: RestablecerPasswordDto) {
    if (!dto.token || !dto.passwordNueva) {
      throw new BadRequestException('token y passwordNueva son requeridos');
    }
    if (dto.passwordNueva.length < 6) {
      throw new BadRequestException('La contraseña nueva debe tener al menos 6 caracteres');
    }
    return this.auth.restablecerPassword(dto);
  }

  @Post('completar-registro')
  completarRegistro(@UsuarioActual() usuario: RequestUsuario, @Body() dto: CompletarRegistroDto) {
    return this.auth.completarRegistro(usuario, dto);
  }

  @Post('cambiar-password')
  cambiarPassword(@UsuarioActual() usuario: RequestUsuario, @Body() dto: CambiarPasswordDto) {
    if (!dto.passwordActual || !dto.passwordNueva) {
      throw new BadRequestException('passwordActual y passwordNueva son requeridos');
    }
    if (dto.passwordNueva.length < 6) {
      throw new BadRequestException('La contraseña nueva debe tener al menos 6 caracteres');
    }
    return this.auth.cambiarPassword(usuario, dto);
  }
}
