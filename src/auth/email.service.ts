import { Injectable, InternalServerErrorException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import nodemailer from 'nodemailer'
import { Options } from 'nodemailer/lib/mailer'

export interface ISendEmailOptions {
  to: string
  subject: string
  text?: string
  html?: string
}

@Injectable()
export class EmailService {
  private transporter: nodemailer.Transporter
  //   private readonly logger = new Logger(MailService.name);

  constructor(private configService: ConfigService) {
    let port = configService.get<number>('SMTP_PORT', 465)
    this.transporter = nodemailer.createTransport({
      host: configService.get<string>('SMTP_HOST'),
      port: port,
      secure: port == 465, // true for 465, false for other ports
      auth: {
        user: configService.get<string>('SMTP_USER'),
        pass: configService.get<string>('SMTP_PASS')
      }
    })
  }

  async sendMail(options: ISendEmailOptions): Promise<void> {
    const fromUser = this.configService.get<string>('SMTP_USER')

    const mailOptions: Options = {
      from: `"devs" <${fromUser}>`,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html
    }

    try {
      const info = await this.transporter.sendMail(mailOptions)
    } catch (error) {
      throw new InternalServerErrorException('Email delivery failed')
    }
  }

  async sendVerificationEmail(email: string, token: string) {
    const appUrl = this.configService.get<string>('APP_URL')
    const verificationUrl = `${appUrl}/api/auth/verify-email?token=${token}`

    await this.sendMail({
      to: email,
      subject: `Verifica tu email`,
      //   text: `Hi ${name}, we are glad to have you on board.`,
      html: `<h2>Welcome! Please verify your email</h2>
        <p>Click the link below to verify your email address. This link expires in 24 hours.</p>
        <a href="${verificationUrl}">Verify Email</a>
        <p>If you didn't create an account, you can safely ignore this email.</p>
      `
    })
  }

  async sendPasswordResetEmail(email: string, token: string) {
    const appUrl = this.configService.get<string>('APP_URL')
    const resetUrl = `${appUrl}/api/auth/reset-password?token=${token}`

    await this.sendMail({
      to: email,
      subject: 'Reset your password',
      html: `<h2>Password Reset Request</h2>
            <p>Click the link below to reset your password. This link expires in 1 hour.</p>
            <a href="${resetUrl}">Reset Password</a>
            <p>If you didn't request a password reset, you can safely ignore this email.</p>
            `
    })
  }
}
