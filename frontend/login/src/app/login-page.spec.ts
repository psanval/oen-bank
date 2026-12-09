import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { LoginPage } from './login-page';

describe('LoginPage', () => {
  let httpTestingController: HttpTestingController;
  let navigateByUrl: ReturnType<typeof vi.fn>;
  let component: LoginPage;

  beforeEach(() => {
    navigateByUrl = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [LoginPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });

    httpTestingController = TestBed.inject(HttpTestingController);
    component = TestBed.createComponent(LoginPage).componentInstance;
  });

  afterEach(() => {
    httpTestingController.verify();
  });

  it('authenticates and navigates without trimming the password', async () => {
    component.usuario.set('  psanval  ');
    component.password.set(' password ');

    const submission = component.onSubmit(new Event('submit'));
    httpTestingController.expectOne('/api/auth/csrf').flush({ token: 'csrf-token' });
    await Promise.resolve();

    const loginRequest = httpTestingController.expectOne('/api/auth/login');
    expect(loginRequest.request.method).toBe('POST');
    expect(loginRequest.request.body).toEqual({
      username: 'psanval',
      password: ' password ',
    });
    loginRequest.flush({ username: 'psanval' });
    await submission;

    expect(navigateByUrl).toHaveBeenCalledWith('/autorizado');
  });
});
