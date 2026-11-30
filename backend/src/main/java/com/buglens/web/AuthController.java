package com.buglens.web;

import com.buglens.dto.AuthDtos.AuthResponse;
import com.buglens.dto.AuthDtos.ChangePasswordRequest;
import com.buglens.dto.AuthDtos.UpdateProfileRequest;
import com.buglens.dto.AuthDtos.LoginRequest;
import com.buglens.dto.AuthDtos.RegisterRequest;
import com.buglens.dto.AuthDtos.UserDto;
import com.buglens.security.AppUserDetails;
import com.buglens.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService auth;

    public AuthController(AuthService auth) {
        this.auth = auth;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegisterRequest req) {
        return auth.register(req);
    }

    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest req) {
        return auth.login(req);
    }

    @GetMapping("/me")
    public UserDto me(@AuthenticationPrincipal AppUserDetails user) {
        return auth.me(user.getId());
    }

    @PutMapping("/me")
    public UserDto updateProfile(@AuthenticationPrincipal AppUserDetails user,
                                 @Valid @RequestBody UpdateProfileRequest req) {
        return auth.updateProfile(user.getId(), req.name());
    }

    @PutMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(@AuthenticationPrincipal AppUserDetails user,
                               @Valid @RequestBody ChangePasswordRequest req) {
        auth.changePassword(user.getId(), req.currentPassword(), req.newPassword());
    }
}
