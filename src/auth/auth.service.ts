import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  NotFoundException
} from '@nestjs/common'

import { JwtService } from '@nestjs/jwt'
import { ConfigService } from '@nestjs/config'
import * as bcrypt from 'bcrypt'
import * as crypto from 'crypto'
import { UserService } from 'src/users/users.service'
import { EmailService } from './email.service'
import type { RegisterDto } from './dto/register.dto'
import type { LoginDto } from './dto/login.dto'
import type { Response } from 'express'
import type { User } from 'src/db/shcema'

@Injectable()
export class AuthService {
  constructor(
    private userService: UserService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private emailService: EmailService
  ) {}

  async register(dto: RegisterDto) {
    const existingUser = await this.userService.findByEmail(dto.email)

    if (existingUser) {
      throw new ConflictException('An account with this email already exists')
    }

    const passwordHash = await bcrypt.hash(dto.password, 12)
    const verificationToken = crypto.randomBytes(32).toString('hex')
    const verificationTokenExpiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1_000 // 24 hours from now
    )

    const user = await this.userService.create({
      email: dto.email,
      name: dto.name,
      passwordHash,
      verificationToken,
      verificationTokenExpiresAt
    })

    this.emailService.sendVerificationEmail(user.email, verificationToken)

    return {
      message:
        'Registration Successful. Please check your email to verify your account'
    }
  }

  async login(dto: LoginDto, res: Response) {
    const user = await this.userService.findByEmail(dto.email)

    if (!user) throw new UnauthorizedException('Invalid email or password')

    const passwordMatch = await bcrypt.compare(dto.password, user.passwordHash)

    if (!passwordMatch)
      throw new UnauthorizedException('Invalid email or password')

    if (!user.isVerified)
      throw new UnauthorizedException('Please verify email before login in')

    const tokens = await this.generateTokens(user)
    await this.saveRefreshToken(user.id, tokens.refreshToken)
    this.setRefreshTokenCookie(res, tokens.refreshToken)

    return {
      accessToken: tokens.accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    }
  }

  private async generateTokens(user: User) {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role
    }

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get('JWT_ACCESS_SECRET'),
      expiresIn: this.configService.get('JWT_ACCESS_EXPIRES_IN')
    })

    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get('JWT_REFRESH_SECRET'),
      expiresIn: this.configService.get('JWT_REFRESH_EXPIERES_IN')
    })

    return {
      accessToken,
      refreshToken
    }
  }

  private async saveRefreshToken(userId: string, refreshToken: string) {
    const refreshTokenHash = await bcrypt.hash(refreshToken, 10)
    await this.userService.update(userId, { refreshTokenHash })
  }

  private setRefreshTokenCookie(res: Response, refreshToken: string) {
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV == 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    })
  }

  async refresh(refreshToken: string, res: Response) {
    if (!refreshToken)
      throw new UnauthorizedException('No refresh Token provided')

    let payload: { sub: string; email: string }

    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get('JWT_REFRESH_SECRET')
      })
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token')
    }

    const user = await this.userService.findByEmail(payload.email)

    if (!user || !user.refreshTokenHash)
      throw new UnauthorizedException('Invalid refresh token')

    const tokenMatch = await bcrypt.compare(refreshToken, user.refreshTokenHash)
    if (!tokenMatch) throw new UnauthorizedException('Invalid refresh token')

    const tokens = await this.generateTokens(user)
    await this.saveRefreshToken(user.id, tokens.refreshToken)
    this.setRefreshTokenCookie(res, tokens.refreshToken)

    return {
      accessToken: tokens.accessToken
    }
  }

  async logout(userId: string, res: Response) {
    await this.userService.update(userId, { refreshTokenHash: null })
    res.clearCookie('refresh_token')
    return { message: 'Logged out successfully' }
  }

  async verifyEmail(token: string, res: Response) {
    const user = await this.userService.findByVerificationToken(token)
    if (!user || !user.verificationToken)
      throw new BadRequestException('Invalid verification')
    if (
      user.verificationTokenExpiresAt &&
      user.verificationTokenExpiresAt < new Date()
    )
      throw new BadRequestException('Verification token has expired')

    await this.userService.update(user.id, {
      isVerified: true,
      verificationToken: null,
      verificationTokenExpiresAt: null
    })

    const tokens = await this.generateTokens(user)
    await this.saveRefreshToken(user.id, tokens.refreshToken)
    this.setRefreshTokenCookie(res, tokens.refreshToken)

    return {
      message: 'Email verified successflully. you are now logged in',
      accessToken: tokens.accessToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    }
  }

  async forgotPassword(email: string) {
    const user = await this.userService.findByEmail(email)
    const message = {
      message:
        'If an accout with that email exists, a reset link has been sent.'
    }
    if (!user) return message

    const resetToken = crypto.randomBytes(32).toString('hex')
    const resetTokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000) // 1 hr

    await this.userService.update(user.id, {
      resetToken,
      resetTokenExpiresAt
    })

    this.emailService.sendPasswordResetEmail(user.email, resetToken)
    return message
  }

  async resetPassword(token: string, newPassword: string) {
    const user = await this.userService.findByResetToken(token)

    if (!user || !user.resetToken)
      throw new BadRequestException('Invalid token')

    if (user.resetTokenExpiresAt && user.resetTokenExpiresAt < new Date())
      throw new BadRequestException(
        'Reset token has expired. Please request a new one'
      )

    const passwordHash = await bcrypt.hash(newPassword, 12)

    await this.userService.update(user.id, {
      passwordHash,
      resetToken: null,
      refreshTokenExpiresAt: null
    })

    return {
      message: 'Pasword reset successful. You can log in'
    }
  }
}
