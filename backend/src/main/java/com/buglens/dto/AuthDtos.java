package com.buglens.dto;

import java.time.Instant;

import com.buglens.domain.User;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public final class AuthDtos {

    private AuthDtos() {
    }

    public record RegisterRequest(
            @NotBlank(message = "Enter your name") @Size(max = 120) String name,
            @NotBlank(message = "Enter your email") @Email(message = "Enter a valid email address") String email,
            @NotBlank @Size(min = 8, max = 100, message = "Use at least 8 characters for the password") String password) {
    }

    public record LoginRequest(
            @NotBlank(message = "Enter your email") @Email(message = "Enter a valid email address") String email,
            @NotBlank(message = "Enter your password") String password) {
    }

    public record UserDto(Long id, String name, String email, Instant createdAt) {
        public static UserDto from(User u) {
            return new UserDto(u.getId(), u.getName(), u.getEmail(), u.getCreatedAt());
        }
    }

    public record AuthResponse(String token, UserDto user) {
    }

    public record UpdateProfileRequest(@NotBlank(message = "Enter your name") @Size(max = 120) String name) {
    }

    public record ChangePasswordRequest(
            @NotBlank(message = "Enter your current password") String currentPassword,
            @NotBlank @Size(min = 8, max = 100, message = "Use at least 8 characters for the new password") String newPassword) {
    }
}
