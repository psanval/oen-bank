import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-login-page',
  templateUrl: './login-page.html',
})
export class LoginPage {
  showPassword = signal(false);
  usuario = signal('');
  password = signal('');
  mensajeError = signal('');
  loginPending = signal(false);

  constructor(
    private readonly http: HttpClient,
    private readonly router: Router,
  ) {}

  togglePassword(): void {
    this.showPassword.update(valorActual => !valorActual);
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();

    const username = this.usuario().trim();
    const password = this.password();
    if (!username || !password.trim()) {
      this.mensajeError.set('Por favor, rellena tu usuario o DNI/NIE y tu contraseña.');
      return;
    }

    this.loginPending.set(true);
    this.mensajeError.set('');
    try {
      await firstValueFrom(this.http.get('/api/auth/csrf'));
      await firstValueFrom(this.http.post('/api/auth/login', { username, password }));
      await this.router.navigateByUrl('/autorizado');
    } catch (error) {
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
      this.mensajeError.set(
        error.status === 401
          ? 'Usuario o contraseña incorrectos.'
          : 'No se pudo completar el acceso. Inténtalo de nuevo.',
      );
    } finally {
      this.loginPending.set(false);
    }
  }
}
