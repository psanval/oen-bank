import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected readonly title = signal('Proyecto-OENBanck-Login');
  showPassword = signal(false);
  usuario = signal('');
  password = signal('');
  mensajeError = signal('');

  togglePassword(): void {
    this.showPassword.update(valorActual => !valorActual);
  }

  onSubmit(event: Event): void {
    event.preventDefault();

    const userValue = this.usuario().trim();
    const passValue = this.password().trim();

    if (!userValue || !passValue) {
      this.mensajeError.set('Por favor, rellena tu usuario o DNI/NIE y tu contraseña.');
      return;
    }

    this.mensajeError.set('');
    console.log('Datos listos para enviar:', {
      usuario: userValue,
      password: passValue,
    });
  }
}