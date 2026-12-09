import { Routes } from '@angular/router';
import { AuthorizedPage } from './authorized-page';
import { authenticatedGuard } from './authenticated.guard';
import { LoginPage } from './login-page';

export const routes: Routes = [
  { path: '', component: LoginPage },
  { path: 'autorizado', component: AuthorizedPage, canActivate: [authenticatedGuard] },
  { path: '**', redirectTo: '' },
];
