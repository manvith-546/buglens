package com.buglens.service;

import com.buglens.domain.User;
import com.buglens.dto.AuthDtos.AuthResponse;
import com.buglens.dto.AuthDtos.LoginRequest;
import com.buglens.dto.AuthDtos.RegisterRequest;
import com.buglens.dto.AuthDtos.UserDto;
import com.buglens.exception.ApiException;
import com.buglens.repository.UserRepository;
import com.buglens.security.JwtService;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final JwtService jwt;
    private final ActivityService activity;

    public AuthService(UserRepository users, PasswordEncoder encoder, JwtService jwt, ActivityService activity) {
        this.users = users;
        this.encoder = encoder;
        this.jwt = jwt;
        this.activity = activity;
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        String email = req.email().trim().toLowerCase();
        if (users.existsByEmailIgnoreCase(email)) {
            throw new ApiException(HttpStatus.CONFLICT, "An account with this email already exists. Sign in instead.");
        }
        User user = users.save(new User(req.name().trim(), email, encoder.encode(req.password())));
        activity.record(user.getId(), "WELCOME", "Account created. Upload a project or import one from GitHub to begin.", null, null);
        return new AuthResponse(jwt.generate(user), UserDto.from(user));
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest req) {
        User user = users.findByEmailIgnoreCase(req.email().trim())
                .filter(u -> encoder.matches(req.password(), u.getPasswordHash()))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Email or password is incorrect."));
        return new AuthResponse(jwt.generate(user), UserDto.from(user));
    }

    @Transactional
    public UserDto updateProfile(Long userId, String name) {
        User user = users.findById(userId).orElseThrow(() -> ApiException.notFound("User"));
        user.setName(name.trim());
        return UserDto.from(user);
    }

    @Transactional
    public void changePassword(Long userId, String currentPassword, String newPassword) {
        User user = users.findById(userId).orElseThrow(() -> ApiException.notFound("User"));
        if (!encoder.matches(currentPassword, user.getPasswordHash())) {
            throw ApiException.badRequest("Your current password is incorrect.");
        }
        user.setPasswordHash(encoder.encode(newPassword));
        activity.record(userId, "ACCOUNT", "Changed password", null, null);
    }

    @Transactional(readOnly = true)
    public UserDto me(Long userId) {
        return users.findById(userId).map(UserDto::from).orElseThrow(() -> ApiException.notFound("User"));
    }
}
